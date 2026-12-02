import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { DataSource, EntityManager } from 'typeorm';
import { decryptText, encryptText } from '../crypto/field-crypto';
import { hasStationAccess } from '../orgs/access';
import { VISIBLE_PROGRAMME } from '../orgs/visibility';
import { limit } from '../rate-limit';
import { CONTACT_RULE_MESSAGE, hasContactDetails } from './text-rules';
import {
  CALL_BACK_KEEP_DAYS,
  CALL_BACK_STATUSES,
  callBackOpen,
  MAX_CALL_BACKS_PER_DAY,
  readCallBackPhone,
  type CallBackStatus,
} from './call-back-rules';

const HOUR = 3600 * 1000;

function signedIn(req: Request): string {
  if (!req.isAuthenticated()) throw new UnauthorizedException('Please sign in first.');
  return (req.user as { id: string }).id;
}

/** A listener's history with one station (or, for shows without a station, one programme). */
export type CallerHistory = {
  requests30: number;
  requestsAll: number;
  callTaps30: number;
  callTapsAll: number;
  callBacks30: number;
  callBacksAll: number;
};

/**
 * How often each listener has sent requests, tapped "Call the show" and
 * asked for a call back, with this station (last 30 days and in all).
 * Keys: `${scopeId}:${listenerId}`, where scope is the station, or the
 * programme for shows with no station.
 */
export async function callerHistory(
  m: EntityManager,
  pairs: { stationId: string | null; programmeId: string; listenerId: string }[],
  now = new Date(),
): Promise<Map<string, CallerHistory>> {
  const out = new Map<string, CallerHistory>();
  const unique = new Map<string, { scope: string; byStation: boolean; listenerId: string }>();
  for (const p of pairs) {
    const scope = p.stationId ?? p.programmeId;
    unique.set(`${scope}:${p.listenerId}`, { scope, byStation: Boolean(p.stationId), listenerId: p.listenerId });
  }
  if (!unique.size) return out;
  const list = [...unique.values()];
  const rows: (CallerHistory & { scope: string; listenerId: string })[] = await m.query(
    `WITH pairs AS (
       SELECT * FROM unnest($1::uuid[], $2::uuid[], $3::boolean[]) AS t(scope, "listenerId", "byStation")
     )
     SELECT pairs.scope, pairs."listenerId",
       (SELECT count(*)::int FROM song_requests q JOIN show_occurrences o ON o.id = q."showOccurrenceId"
         WHERE q."listenerId" = pairs."listenerId" AND (CASE WHEN pairs."byStation" THEN o."stationId" ELSE o."programmeId" END) = pairs.scope
           AND q."createdAt" > $4) AS "requests30",
       (SELECT count(*)::int FROM song_requests q JOIN show_occurrences o ON o.id = q."showOccurrenceId"
         WHERE q."listenerId" = pairs."listenerId" AND (CASE WHEN pairs."byStation" THEN o."stationId" ELSE o."programmeId" END) = pairs.scope) AS "requestsAll",
       (SELECT count(*)::int FROM engagement_events e JOIN show_occurrences o ON o.id = e."showOccurrenceId"
         WHERE e.type = 'call_tap' AND e."listenerId" = pairs."listenerId"
           AND (CASE WHEN pairs."byStation" THEN o."stationId" ELSE o."programmeId" END) = pairs.scope AND e."createdAt" > $4) AS "callTaps30",
       (SELECT count(*)::int FROM engagement_events e JOIN show_occurrences o ON o.id = e."showOccurrenceId"
         WHERE e.type = 'call_tap' AND e."listenerId" = pairs."listenerId"
           AND (CASE WHEN pairs."byStation" THEN o."stationId" ELSE o."programmeId" END) = pairs.scope) AS "callTapsAll",
       (SELECT count(*)::int FROM call_backs c
         WHERE c."listenerId" = pairs."listenerId" AND c.status <> 'cancelled'
           AND (CASE WHEN pairs."byStation" THEN c."stationId" ELSE c."programmeId" END) = pairs.scope AND c."createdAt" > $4) AS "callBacks30",
       (SELECT count(*)::int FROM call_backs c
         WHERE c."listenerId" = pairs."listenerId" AND c.status <> 'cancelled'
           AND (CASE WHEN pairs."byStation" THEN c."stationId" ELSE c."programmeId" END) = pairs.scope) AS "callBacksAll"
     FROM pairs`,
    [list.map((p) => p.scope), list.map((p) => p.listenerId), list.map((p) => p.byStation), new Date(now.getTime() - 30 * 24 * HOUR)],
  );
  for (const r of rows) {
    const { scope, listenerId, ...h } = r;
    out.set(`${scope}:${listenerId}`, h);
  }
  return out;
}

export type TeamCallBack = {
  id: string;
  listenerId: string;
  listenerName: string;
  phone: string | null;
  note: string | null;
  status: CallBackStatus;
  createdAt: Date;
  handledAt: Date | null;
};

/** Call-back requests for the shows in a queue; phone numbers only for those who can act on them. */
export async function callBacksForShows(m: EntityManager, showIds: string[], withPhones: boolean) {
  const out = new Map<string, TeamCallBack[]>();
  if (!showIds.length) return out;
  const rows: (TeamCallBack & { showOccurrenceId: string })[] = await m.query(
    `SELECT c.id, c."showOccurrenceId", c."listenerId", COALESCE(NULLIF(l."displayName", ''), 'A listener') AS "listenerName",
            c.phone, c.note, c.status, c."createdAt", c."handledAt"
       FROM call_backs c JOIN listeners l ON l.id = c."listenerId"
      WHERE c."showOccurrenceId" = ANY($1) AND c.status <> 'cancelled'
      ORDER BY c."createdAt"`,
    [showIds],
  );
  for (const { showOccurrenceId, ...r } of rows) {
    const list = out.get(showOccurrenceId) ?? [];
    list.push({ ...r, phone: withPhones ? decryptText(r.phone) : null });
    out.set(showOccurrenceId, list);
  }
  return out;
}

/**
 * "Request a call back": on programmes where the station or RJ turned it
 * on, a listener asks the studio to call them during a live or coming
 * show. The number is encrypted, shown only to the show's RJs and staff who
 * can edit programmes, and cleared after 30 days.
 */
@Injectable()
export class CallBacksService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly dataSource: DataSource) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.clearOldPhones().catch(() => undefined), HOUR);
    this.timer.unref();
    setTimeout(() => void this.clearOldPhones().catch(() => undefined), 90_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async clearOldPhones(now = new Date()) {
    await this.dataSource.query(
      `UPDATE call_backs SET phone = NULL, "phoneClearedAt" = $1
        WHERE "phoneClearedAt" IS NULL AND "createdAt" < $1::timestamptz - make_interval(days => $2)`,
      [now, CALL_BACK_KEEP_DAYS],
    );
  }

  private async show(showId: string) {
    const [show] = await this.dataSource.query(
      `SELECT o.id, o."startsAt", o."endsAt", o.status, o."stationId", o."programmeId", p."callBack", p.name AS "programmeName",
              COALESCE((SELECT ps."isRepeat" FROM programme_schedules ps WHERE ps.id = o."scheduleId"), false) AS "isRepeat"
         FROM show_occurrences o JOIN programmes p ON p.id = o."programmeId"
        WHERE o.id = $1 AND p."isActive" = true AND ${VISIBLE_PROGRAMME()}`,
      [showId],
    );
    if (!show) throw new NotFoundException('Show not found.');
    return show as {
      id: string; startsAt: Date; endsAt: Date; status: string; stationId: string | null; programmeId: string; callBack: boolean; programmeName: string;
      isRepeat: boolean;
    };
  }

  /** The signed-in listener's call back for a show, if any. */
  async mine(listenerId: string, showId: string) {
    const show = await this.show(showId);
    const [row] = await this.dataSource.query(
      `SELECT id, status, note, "createdAt", "handledAt" FROM call_backs
        WHERE "showOccurrenceId" = $1 AND "listenerId" = $2 AND status <> 'cancelled'`,
      [showId, listenerId],
    );
    return { available: show.callBack && !show.isRepeat, open: callBackOpen(new Date(show.startsAt), new Date(show.endsAt), show.status), request: row ?? null };
  }

  async create(listenerId: string, showId: string, input: { phone?: unknown; note?: unknown }, now = new Date()) {
    const read = readCallBackPhone(input.phone);
    if ('error' in read) throw new BadRequestException(read.error);
    const phone = read.phone;
    const note = typeof input.note === 'string' ? input.note.trim().replace(/\s+/g, ' ').slice(0, 200) || null : null;
    if (note && hasContactDetails(note)) throw new BadRequestException(CONTACT_RULE_MESSAGE);
    const show = await this.show(showId);
    if (!show.callBack) throw new ForbiddenException('This programme is not taking call-back requests.');
    if (show.isRepeat) throw new ForbiddenException('This show is a repeat of an earlier broadcast, so the studio cannot call back.');
    if (!callBackOpen(new Date(show.startsAt), new Date(show.endsAt), show.status, now)) {
      throw new ForbiddenException('You can ask for a call back from 24 hours before the show until it ends.');
    }
    return this.dataSource.transaction(async (m) => {
      await m.query(`SELECT pg_advisory_xact_lock(hashtext('call-back:' || $1))`, [listenerId]);
      const [dup] = await m.query(
        `SELECT 1 FROM call_backs WHERE "showOccurrenceId" = $1 AND "listenerId" = $2 AND status <> 'cancelled'`,
        [showId, listenerId],
      );
      if (dup) throw new BadRequestException('You have already asked for a call back for this show.');
      const [{ today }] = await m.query(
        `SELECT count(*)::int AS today FROM call_backs WHERE "listenerId" = $1 AND "createdAt" > $2::timestamptz - interval '1 day'`,
        [listenerId, now],
      );
      if (today >= MAX_CALL_BACKS_PER_DAY) throw new ForbiddenException('You have asked for a lot of call backs today. Please try again tomorrow.');
      const [row] = await m.query(
        `INSERT INTO call_backs ("showOccurrenceId", "programmeId", "stationId", "listenerId", phone, note)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, status, note, "createdAt"`,
        [showId, show.programmeId, show.stationId, listenerId, encryptText(phone), note],
      );
      return row;
    });
  }

  async cancel(listenerId: string, showId: string) {
    const rows = await this.dataSource.query(
      `UPDATE call_backs SET status = 'cancelled', phone = NULL, "phoneClearedAt" = now()
        WHERE "showOccurrenceId" = $1 AND "listenerId" = $2 AND status = 'new' RETURNING id`,
      [showId, listenerId],
    );
    const list = Array.isArray(rows[0]) ? rows[0] : rows;
    if (!list.length) throw new BadRequestException('There is no waiting call-back request to cancel.');
    return { cancelled: true };
  }

  /** The show's RJs, or staff with Programmes edit at its station, mark a call back. */
  async setStatus(listenerId: string, id: string, status: unknown) {
    if (typeof status !== 'string' || !(CALL_BACK_STATUSES as readonly string[]).includes(status) || status === 'cancelled') {
      throw new BadRequestException('Choose called, no answer, done, or back to waiting.');
    }
    const m = this.dataSource.manager;
    const [c] = await m.query(`SELECT id, "showOccurrenceId", "stationId", status FROM call_backs WHERE id = $1`, [id]);
    if (!c || c.status === 'cancelled') throw new NotFoundException('Call back not found.');
    const [host] = await m.query(
      `SELECT 1 FROM show_occurrence_hosts h JOIN rjs r ON r.id = h."rjId"
        WHERE h."occurrenceId" = $1 AND r."ownerListenerId" = $2 AND r."isActive" = true AND r."suspendedAt" IS NULL`,
      [c.showOccurrenceId, listenerId],
    );
    if (!host && !(await hasStationAccess(m, listenerId, c.stationId, 'programmes', 'edit'))) {
      throw new ForbiddenException('Only the RJs hosting this show, or its station, can handle its call backs.');
    }
    await m.query(
      `UPDATE call_backs SET status = $2::varchar, "handledByListenerId" = $3, "handledAt" = CASE WHEN $2::varchar = 'new' THEN NULL ELSE now() END WHERE id = $1`,
      [id, status, status === 'new' ? null : listenerId],
    );
    return { id, status };
  }
}

@Controller()
export class CallBacksController {
  constructor(private readonly callBacks: CallBacksService) {}

  @Get('shows/:showId/call-back')
  mine(@Req() req: Request, @Param('showId', ParseUUIDPipe) showId: string) {
    return this.callBacks.mine(signedIn(req), showId);
  }

  @Post('shows/:showId/call-back')
  create(@Req() req: Request, @Param('showId', ParseUUIDPipe) showId: string, @Body() body: { phone?: unknown; note?: unknown }) {
    const listenerId = signedIn(req);
    limit(req, 'call-back', 20, HOUR);
    return this.callBacks.create(listenerId, showId, body ?? {});
  }

  @Delete('shows/:showId/call-back')
  cancel(@Req() req: Request, @Param('showId', ParseUUIDPipe) showId: string) {
    return this.callBacks.cancel(signedIn(req), showId);
  }

  @Patch('shows/call-backs/:id')
  setStatus(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: { status?: unknown }) {
    return this.callBacks.setStatus(signedIn(req), id, body?.status);
  }
}
