import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { DataSource } from 'typeorm';
import { VISIBLE_PROGRAMME } from '../orgs/visibility';
import { limit } from '../rate-limit';
import { recordStep } from '../pilot/steps';
import { onAirName } from './on-air';
import { activityState, arrivedAfterReview, icsCalendar, IcsEvent, reviewAt, slotRange } from './review-rules';
import { SongRequestsService } from './song-requests.service';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const SITE = (process.env.FRONTEND_URL ?? 'https://nowrj.com').replace(/\/$/, '');
const PUBLIC_RJ = `r."isActive" = true AND r."verificationStatus" IN ('verified', 'legacy') AND r."suspendedAt" IS NULL`;

type Row = {
  id: string;
  kind: string;
  songTitle: string | null;
  artist: string | null;
  message: string | null;
  dedicatedTo: string | null;
  status: string;
  okOnAir: boolean | null;
  nameOnAir: string;
  seenAt: Date | null;
  plannedSlot: number | null;
  pickedAt: Date | null;
  goingOnAirAt: Date | null;
  goingOnAirIn: number | null;
  handledAt: Date | null;
  shareCode: string | null;
  createdAt: Date;
  showId: string;
  startsAt: Date;
  endsAt: Date;
  showStatus: string;
  reviewMinutesBefore: number;
  programmeId: string;
  programmeName: string;
  programmeSlug: string;
  stationName: string | null;
  stationSlug: string | null;
  hosts: { name: string; slug: string; photoUrl: string | null }[];
};

/** One query for a listener's requests with their show, programme, station and hosts (`q` = the request). */
const QUERY = `
  SELECT q.id, q.kind, q."songTitle", q.artist, q.message, q."dedicatedTo", q.status, q."okOnAir", q."nameOnAir",
         q."seenAt", q."plannedSlot", q."pickedAt", q."goingOnAirAt", q."goingOnAirIn", q."handledAt", q."shareCode", q."createdAt",
         o.id AS "showId", o."startsAt", o."endsAt", o.status AS "showStatus",
         p."reviewMinutesBefore", p.id AS "programmeId", p.name AS "programmeName", p.slug AS "programmeSlug",
         s.name AS "stationName", s.slug AS "stationSlug",
         COALESCE((SELECT json_agg(json_build_object('name', r.name, 'slug', r.slug, 'photoUrl', r."photoUrl") ORDER BY r.name)
                     FROM show_occurrence_hosts h JOIN rjs r ON r.id = h."rjId"
                    WHERE h."occurrenceId" = o.id AND ${PUBLIC_RJ}), '[]') AS hosts
    FROM song_requests q
    JOIN show_occurrences o ON o.id = q."showOccurrenceId"
    JOIN programmes p ON p.id = o."programmeId"
    LEFT JOIN stations s ON s.id = o."stationId"
`;

function code() {
  return randomBytes(8).toString('base64url').replace(/[-_]/g, 'x').slice(0, 10);
}

/**
 * My activity: a listener's own requests, dedications, messages and
 * questions with where each one stands (sent, seen, picked for a time,
 * going on air, aired, not picked), plus calendar files and share links.
 */
@Injectable()
export class ActivityService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly requests: SongRequestsService,
  ) {}

  private view(r: Row, now: Date) {
    const startsAt = new Date(r.startsAt);
    const endsAt = new Date(r.endsAt);
    const state = activityState(
      { status: r.status, seenAt: r.seenAt, plannedSlot: r.plannedSlot, goingOnAirAt: r.goingOnAirAt },
      { endsAt, status: r.showStatus },
      now,
    );
    return {
      id: r.id,
      kind: r.kind,
      songTitle: r.songTitle,
      artist: r.artist,
      message: r.message,
      dedicatedTo: r.dedicatedTo,
      okOnAir: r.okOnAir,
      state,
      createdAt: r.createdAt,
      show: { id: r.showId, startsAt, endsAt, cancelled: r.showStatus !== 'scheduled' },
      programme: { id: r.programmeId, name: r.programmeName, slug: r.programmeSlug },
      station: r.stationName ? { name: r.stationName, slug: r.stationSlug } : null,
      hosts: r.hosts.map((h) => h.name),
      reviewAt: reviewAt(startsAt, r.reviewMinutesBefore),
      late: arrivedAfterReview(new Date(r.createdAt), startsAt, r.reviewMinutesBefore),
      planned: r.plannedSlot === null ? null : slotRange(startsAt, endsAt, r.plannedSlot),
      goingOnAir: r.goingOnAirAt ? { at: r.goingOnAirAt, inMinutes: r.goingOnAirIn ?? 0 } : null,
      airedAt: r.status === 'played' ? r.handledAt : null,
      /** Only messages that may be read on air can be shared. */
      shareable: r.okOnAir !== false,
      shareCode: r.shareCode,
    };
  }

  /** The last 60 days, newest first. Opening it clears the dot on the account menu. */
  async list(listenerId: string, now = new Date()) {
    const rows: Row[] = await this.dataSource.query(
      `${QUERY}
       WHERE q."listenerId" = $1 AND q."createdAt" > $2
       ORDER BY o."startsAt" DESC, q."createdAt" DESC
       LIMIT 150`,
      [listenerId, new Date(now.getTime() - 60 * DAY)],
    );
    const callBacks = await this.dataSource.query(
      `SELECT c.id, c.status, c.note, c."createdAt", c."handledAt",
              o.id AS "showId", o."startsAt", o."endsAt", o.status AS "showStatus",
              p.name AS "programmeName", p.slug AS "programmeSlug", s.name AS "stationName"
         FROM call_backs c
         JOIN show_occurrences o ON o.id = c."showOccurrenceId"
         JOIN programmes p ON p.id = c."programmeId"
         LEFT JOIN stations s ON s.id = c."stationId"
        WHERE c."listenerId" = $1 AND c.status <> 'cancelled' AND c."createdAt" > $2
        ORDER BY o."startsAt" DESC LIMIT 50`,
      [listenerId, new Date(now.getTime() - 60 * DAY)],
    );
    await this.dataSource.query(`UPDATE listeners SET "activitySeenAt" = now() WHERE id = $1`, [listenerId]);
    return {
      items: rows.map((r) => this.view(r, now)),
      callBacks: (callBacks as { showStatus: string; endsAt: Date }[]).map((c) => ({
        ...c,
        showEnded: c.showStatus !== 'scheduled' || new Date(c.endsAt).getTime() <= now.getTime(),
      })),
    };
  }

  private async own(listenerId: string, id: string): Promise<Row> {
    const [row]: Row[] = await this.dataSource.query(`${QUERY} WHERE q.id = $1 AND q."listenerId" = $2`, [id, listenerId]);
    if (!row) throw new NotFoundException('Not found.');
    return row;
  }

  /** A public link for one of the listener's moments: /m/<code>. */
  async share(listenerId: string, id: string) {
    const row = await this.own(listenerId, id);
    if (row.okOnAir === false) throw new ForbiddenException('You asked for this not to be read on air, so it cannot be shared.');
    let shareCode = row.shareCode;
    if (!shareCode) {
      for (let i = 0; i < 5 && !shareCode; i++) {
        const candidate = code();
        const done = await this.dataSource.query(
          `UPDATE song_requests SET "shareCode" = $1 WHERE id = $2 AND "shareCode" IS NULL
             AND NOT EXISTS (SELECT 1 FROM song_requests WHERE "shareCode" = $1) RETURNING "shareCode"`,
          [candidate, id],
        );
        // An UPDATE … RETURNING comes back as [rows, count] from the Postgres driver.
        const rows = Array.isArray(done[0]) ? done[0] : done;
        shareCode = rows[0]?.shareCode ?? null;
      }
      if (!shareCode) {
        const [again] = await this.dataSource.query(`SELECT "shareCode" FROM song_requests WHERE id = $1`, [id]);
        shareCode = again?.shareCode ?? null;
      }
      if (!shareCode) throw new BadRequestException('Could not make a link. Please try again.');
    }
    return { code: shareCode, path: `/m/${shareCode}` };
  }

  /** Not picked last time: send the same thing to the next show of the programme. */
  async again(listenerId: string, id: string, now = new Date()) {
    const row = await this.own(listenerId, id);
    const state = this.view(row, now).state;
    if (state !== 'not_picked') throw new BadRequestException('You can send it again once the RJ has decided, or the show has ended.');
    const shows: { id: string; startsAt: Date }[] = await this.dataSource.query(
      `SELECT id, "startsAt" FROM show_occurrences
        WHERE "programmeId" = $1 AND status = 'scheduled' AND "endsAt" > $2
        ORDER BY "startsAt" LIMIT 4`,
      [row.programmeId, now],
    );
    const input = {
      kind: row.kind === 'question' ? 'question' : row.kind,
      songTitle: row.songTitle ?? undefined,
      artist: row.artist ?? undefined,
      message: row.message ?? undefined,
      question: row.kind === 'question' ? row.message ?? undefined : undefined,
      dedicatedTo: row.dedicatedTo ?? undefined,
      nameOnAir: row.nameOnAir,
      okOnAir: row.okOnAir ?? true,
    };
    let lastError: unknown = null;
    for (const show of shows) {
      if (show.id === row.showId) continue;
      try {
        const sent = await this.requests.create(listenerId, show.id, input, now);
        return { ...sent, showId: show.id, startsAt: show.startsAt };
      } catch (e) {
        lastError = e;
        // A repeat airing takes no requests: try the next show.
        if (e instanceof BadRequestException && /repeat/i.test(e.message)) continue;
        break;
      }
    }
    const next = shows.find((s) => s.id !== row.showId);
    if (!next) throw new BadRequestException('There is no upcoming show of this programme yet.');
    if (lastError instanceof ForbiddenException && /open 24 hours/.test(lastError.message)) {
      const opens = new Date(new Date(next.startsAt).getTime() - DAY);
      throw new BadRequestException(
        `The next show opens for requests at ${opens.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: 'numeric', minute: '2-digit' })}. Send it again then.`,
      );
    }
    throw lastError instanceof Error ? lastError : new BadRequestException('Could not send it again.');
  }

  /** A calendar event for one request: the planned part of the show, or the whole show. */
  async requestCalendar(listenerId: string, id: string) {
    const row = await this.own(listenerId, id);
    const startsAt = new Date(row.startsAt);
    const endsAt = new Date(row.endsAt);
    const slot = row.plannedSlot === null ? null : slotRange(startsAt, endsAt, row.plannedSlot);
    const what = row.kind === 'dedication' ? 'dedication' : row.kind === 'question' ? 'question' : row.kind === 'song' ? 'song request' : 'message';
    const station = row.stationName ? ` on ${row.stationName}` : '';
    const event: IcsEvent = {
      uid: `request-${row.id}`,
      start: slot?.from ?? startsAt,
      end: slot?.to ?? endsAt,
      title: slot ? `Your ${what} on ${row.programmeName}${station}` : `${row.programmeName}${station}: listen for your ${what}`,
      description: slot
        ? `The RJ plans to read your ${what} in this part of the show. Tune in!`
        : `You sent a ${what} for this show. Tune in to hear if it is read.`,
      url: `${SITE}/programme/${row.programmeSlug}`,
      alarmMinutes: slot ? 5 : 10,
      cancelled: row.showStatus !== 'scheduled',
    };
    return icsCalendar(`NowRJ: ${row.programmeName}`, [event]);
  }

  /**
   * A programme's coming shows as a calendar to subscribe to (it updates
   * itself when shows move or are cancelled). With review=1 it holds the RJ's
   * review times instead.
   */
  async programmeCalendar(slug: string, review: boolean, now = new Date()) {
    const [programme]: { id: string; name: string; slug: string; reviewMinutesBefore: number; stationName: string | null }[] =
      await this.dataSource.query(
        `SELECT p.id, p.name, p.slug, p."reviewMinutesBefore", s.name AS "stationName"
           FROM programmes p LEFT JOIN stations s ON s.id = p."stationId"
          WHERE p.slug = $1 AND p."isActive" = true AND ${VISIBLE_PROGRAMME()}`,
        [slug],
      );
    if (!programme) throw new NotFoundException('Programme not found.');
    const shows: { id: string; startsAt: Date; endsAt: Date; status: string; hosts: string[] | null }[] = await this.dataSource.query(
      `SELECT o.id, o."startsAt", o."endsAt", o.status,
              (SELECT array_agg(r.name ORDER BY r.name) FROM show_occurrence_hosts h JOIN rjs r ON r.id = h."rjId"
                WHERE h."occurrenceId" = o.id AND ${PUBLIC_RJ}) AS hosts
         FROM show_occurrences o
        WHERE o."programmeId" = $1 AND o."endsAt" > $2 AND o."startsAt" < $3
        ORDER BY o."startsAt"`,
      [programme.id, new Date(now.getTime() - DAY), new Date(now.getTime() + 15 * DAY)],
    );
    const station = programme.stationName ? ` · ${programme.stationName}` : '';
    const url = `${SITE}/programme/${programme.slug}`;
    const events: IcsEvent[] = [];
    for (const s of shows) {
      const startsAt = new Date(s.startsAt);
      if (review) {
        const at = reviewAt(startsAt, programme.reviewMinutesBefore);
        if (!at) continue;
        events.push({
          uid: `review-${s.id}`,
          start: at,
          end: new Date(at.getTime() + 15 * 60 * 1000),
          title: `Pick requests for ${programme.name}`,
          description: `Open your NowRJ dashboard and pick listener requests for the show at ${startsAt.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}.`,
          url: `${SITE}/rj/dashboard`,
          alarmMinutes: 0,
          cancelled: s.status !== 'scheduled',
        });
      } else {
        const hosts = s.hosts?.length ? ` with ${s.hosts.join(', ')}` : '';
        events.push({
          uid: `show-${s.id}`,
          start: startsAt,
          end: new Date(s.endsAt),
          title: `${programme.name}${hosts}${station}`,
          description: `Request songs, react and call the show on NowRJ: ${url}`,
          url,
          alarmMinutes: 10,
          cancelled: s.status !== 'scheduled',
        });
      }
    }
    return icsCalendar(review ? `Review: ${programme.name}` : `${programme.name} (NowRJ)`, events, now);
  }

  /** What anyone with the link sees of a shared moment. */
  async moment(codeValue: string, now = new Date()) {
    if (!/^[A-Za-z0-9]{6,16}$/.test(codeValue)) throw new NotFoundException('Not found.');
    const [row]: (Row & { displayName: string | null })[] = await this.dataSource.query(
      `${QUERY.replace('SELECT q.id', 'SELECT l."displayName", q.id')}
       JOIN listeners l ON l.id = q."listenerId" AND l."isActive" = true
       WHERE q."shareCode" = $1 AND q."okOnAir" IS DISTINCT FROM false AND p."isActive" = true AND ${VISIBLE_PROGRAMME()}`,
      [codeValue],
    );
    if (!row) throw new NotFoundException('Not found.');
    const v = this.view(row, now);
    // Friends never see "not picked": that stays between the listener and the RJ.
    const state = v.state === 'aired' ? 'aired' : v.state === 'going_on_air' ? 'going_on_air' : v.state === 'picked' ? 'picked' : 'sent';
    return {
      kind: v.kind,
      songTitle: v.songTitle,
      artist: v.artist,
      message: v.message,
      dedicatedTo: v.dedicatedTo,
      from: onAirName(row.displayName, row.nameOnAir),
      state,
      show: { startsAt: v.show.startsAt, endsAt: v.show.endsAt, past: v.show.endsAt.getTime() <= now.getTime() },
      planned: state === 'picked' || state === 'going_on_air' ? v.planned : null,
      airedAt: v.airedAt,
      programme: v.programme,
      station: v.station,
      hosts: row.hosts,
    };
  }
}

function signedIn(req: Request): string {
  if (!req.isAuthenticated()) throw new UnauthorizedException('Please sign in first.');
  return (req.user as { id: string }).id;
}

/** My activity: GET me/activity; share and send-again actions. */
@Controller('me/activity')
export class ActivityController {
  constructor(
    private readonly activity: ActivityService,
    private readonly dataSource: DataSource,
  ) {}

  @Get()
  list(@Req() req: Request) {
    return this.activity.list(signedIn(req));
  }

  @Post(':id/share')
  async share(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const listenerId = signedIn(req);
    limit(req, 'moment-share', 60, HOUR);
    return this.activity.share(listenerId, id);
  }

  @Post(':id/again')
  async again(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const listenerId = signedIn(req);
    limit(req, 'request-again', 30, HOUR);
    const sent = await this.activity.again(listenerId, id);
    await recordStep(this.dataSource.manager, req, 'message', { showId: sent.showId });
    return sent;
  }
}

/** Calendar files: one request (signed in), or a programme's shows to subscribe to (public). */
@Controller('calendar')
export class CalendarController {
  constructor(private readonly activity: ActivityService) {}

  @Get('request/:id')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  async request(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Param('id') raw: string) {
    const id = raw.replace(/\.ics$/, '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('Not found.');
    res.setHeader('Content-Disposition', 'inline; filename="nowrj.ics"');
    return this.activity.requestCalendar(signedIn(req), id);
  }

  @Get('programme/:slug')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=900')
  async programme(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Param('slug') raw: string, @Query('review') review?: string) {
    limit(req, 'calendar-feed', 600, HOUR);
    const slug = raw.replace(/\.ics$/, '');
    if (!/^[a-z0-9-]{1,200}$/.test(slug)) throw new NotFoundException('Not found.');
    res.setHeader('Content-Disposition', `inline; filename="${slug}.ics"`);
    return this.activity.programmeCalendar(slug, review === '1');
  }
}

/** A moment a listener shared: GET pages/moment/<code>. */
@Controller('pages')
export class MomentController {
  constructor(private readonly activity: ActivityService) {}

  @Get('moment/:code')
  moment(@Param('code') codeValue: string) {
    return this.activity.moment(codeValue);
  }
}
