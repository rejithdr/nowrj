import { parseReviewMinutes } from '../shows/review-rules';
import { assertNotNetworkStation } from '../orgs/invite-rules';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { assertRjCanAct } from './rj-status';
import { randomBytes } from 'node:crypto';
import { Rj } from '../rj.entity';
import { Station } from '../station.entity';
import { Programme } from '../programme.entity';
import { ProgrammeRj } from '../programme-rj.entity';
import { ProgrammeOwnership } from '../programme-ownership.entity';
import { RjStationAffiliation } from '../rj-station-affiliation.entity';
import { StationInvite } from '../station-invite.entity';
import { ProgrammeSchedule } from '../programme-schedule.entity';
import { writeAudit } from '../onboarding/helpers';
import { participationSettings } from '../network/participation-settings';
import {
  describeDays,
  normaliseSlot,
  Slot,
  SlotInput,
  slotsOverlap,
} from '../programmes/schedule-rules';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PHONE = /^\+?[0-9][0-9 -]{5,18}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type SetStationInput = { stationId?: string; joinedOn?: string };
export type InviteInput = {
  stationName?: string;
  city?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
};
export type ProgrammeInput = {
  name?: string;
  stationId?: string | null;
  stationInviteId?: string | null;
  /** One or more time slots: days of the week plus start and end time. */
  schedule?: SlotInput[];
  callInPhone?: string | null;
  /** Minutes before each show when the RJ reviews requests (0 = no set time). */
  reviewMinutesBefore?: unknown;
  /** Listeners can ask the studio to call them back during the show. */
  callBack?: unknown;
};

/**
 * The studio's own settings for a programme (network copies included): the
 * review time and whether listeners can ask for a call back. Only fields sent.
 */
export function studioSettings(input: { reviewMinutesBefore?: unknown; callBack?: unknown }): { reviewMinutesBefore?: number; callBack?: boolean } {
  const out: { reviewMinutesBefore?: number; callBack?: boolean } = {};
  const minutes = parseReviewMinutes(input.reviewMinutesBefore);
  if (typeof minutes === 'string') throw new BadRequestException(minutes);
  if (minutes !== undefined) out.reviewMinutesBefore = minutes;
  if (input.callBack !== undefined) {
    if (typeof input.callBack !== 'boolean') throw new BadRequestException('Choose whether listeners can ask for a call back.');
    out.callBack = input.callBack;
  }
  return out;
}

/** Weekday order: earliest first day, then earliest start time. */
function bySlotOrder(
  a: { daysOfWeek: number[]; startTime: string },
  b: { daysOfWeek: number[]; startTime: string },
) {
  return Math.min(...a.daysOfWeek) - Math.min(...b.daysOfWeek) || a.startTime.localeCompare(b.startTime);
}

/** A programme can have at most this many time slots (e.g. 7 days × 4 slots). */
const MAX_SLOTS = 28;

export function parseSlots(inputs: SlotInput[] | undefined): Slot[] {
  if (inputs !== undefined && !Array.isArray(inputs)) throw new BadRequestException('Send the time slots as a list.');
  if ((inputs?.length ?? 0) > MAX_SLOTS) throw new BadRequestException(`A programme can have up to ${MAX_SLOTS} time slots.`);
  const slots: Slot[] = [];
  for (const [index, input] of (inputs ?? []).entries()) {
    const slot = normaliseSlot(input ?? {});
    if (typeof slot === 'string') {
      throw new BadRequestException(inputs!.length > 1 ? `Time slot ${index + 1}: ${slot}` : slot);
    }
    const clash = slots.findIndex((other) => slotsOverlap(slot, other));
    if (clash >= 0) {
      throw new BadRequestException(`Time slots ${clash + 1} and ${index + 1} overlap.`);
    }
    slots.push(slot);
  }
  return slots;
}

/**
 * Validates the listener-interaction settings of a programme: song requests or
 * questions, and the notice shown above the question box (empty = default).
 */
export function programmeSettings(input: { interactionType?: string; noticeText?: string | null }) {
  const out: { interactionType?: 'song' | 'question'; noticeText?: string | null } = {};
  if (input.interactionType !== undefined) {
    if (input.interactionType !== 'song' && input.interactionType !== 'question') {
      throw new BadRequestException('Choose song requests or questions.');
    }
    out.interactionType = input.interactionType;
  }
  if (input.noticeText !== undefined) {
    const text = clean(input.noticeText);
    if (text && text.length > 300) throw new BadRequestException('The notice is too long (300 characters at most).');
    out.noticeText = text;
  }
  return out;
}

export { todayInIndia } from './dates';
import { todayInIndia } from './dates';

function dayBefore(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function checkPhone(value: string | null, label: string) {
  if (value && !PHONE.test(value)) {
    throw new BadRequestException(`${label} must be 6 to 19 digits, optionally starting with +.`);
  }
}

/**
 * Everything an RJ manages from their own dashboard. Every method starts
 * from the signed-in listener and only touches that listener's RJ profile.
 */
@Injectable()
export class RjDashboardService {
  constructor(private readonly dataSource: DataSource) {}

  private async ownRj(listenerId: string, manager: EntityManager = this.dataSource.manager) {
    const rj = await manager.findOne(Rj, {
      where: { ownerListener: { id: listenerId } },
    });
    if (!rj) {
      throw new NotFoundException('Register your RJ profile first.');
    }
    return assertRjCanAct(rj);
  }

  // ---------------------------------------------------------------- station

  async getStationHistory(listenerId: string) {
    const rj = await this.ownRj(listenerId);
    const rows = await this.dataSource.manager.find(RjStationAffiliation, {
      where: { rjId: rj.id },
      relations: { station: true },
      order: { joinedOn: 'DESC', createdAt: 'DESC' },
    });
    return rows.map((row) => ({
      id: row.id,
      stationId: row.stationId,
      stationName: row.station.name,
      joinedOn: row.joinedOn,
      leftOn: row.leftOn,
      verificationStatus: row.verificationStatus,
      stationNote: row.stationNote,
      current: row.leftOn === null,
    }));
  }

  /**
   * Sets the RJ's current station. Any current station is closed the day
   * before the new joining date, so the history reads like a CV.
   */
  async setStation(listenerId: string, input: SetStationInput) {
    const joinedOn = input.joinedOn?.trim() || todayInIndia();
    if (!DATE.test(joinedOn) || Number.isNaN(Date.parse(joinedOn))) {
      throw new BadRequestException('Joining date must be a valid date.');
    }
    if (joinedOn > todayInIndia()) {
      throw new BadRequestException('Joining date cannot be in the future.');
    }
    if (!input.stationId) {
      throw new BadRequestException('Choose a station.');
    }

    return this.dataSource.transaction(async (manager) => {
      const rj = await this.ownRj(listenerId, manager);
      const station = await manager.findOne(Station, {
        where: { id: input.stationId, isActive: true, verificationStatus: In(['verified', 'legacy']) },
      });
      if (!station) {
        throw new NotFoundException('Station not found.');
      }
      await assertNotNetworkStation(manager, station.id);

      const current = await manager.findOne(RjStationAffiliation, {
        where: { rjId: rj.id, leftOn: IsNull() },
      });

      if (current) {
        if (current.stationId === station.id) {
          throw new ConflictException(`${station.name} is already your current station.`);
        }
        if (joinedOn <= current.joinedOn) {
          throw new BadRequestException(
            `The new joining date must be after ${current.joinedOn}, when you joined your current station.`,
          );
        }
        current.leftOn = dayBefore(joinedOn);
        await manager.save(current);
      }

      const created = await manager.save(
        manager.create(RjStationAffiliation, {
          rjId: rj.id,
          stationId: station.id,
          joinedOn,
          leftOn: null,
          verificationStatus: 'pending',
        }),
      );

      // rjs.stationId stays as a shortcut to the current station.
      await manager.update(Rj, { id: rj.id }, { stationId: station.id });

      return {
        id: created.id,
        stationId: station.id,
        stationName: station.name,
        joinedOn,
        previousLeftOn: current?.leftOn ?? null,
      };
    });
  }

  // ---------------------------------------------------------------- invites

  async listInvites(listenerId: string) {
    const rj = await this.ownRj(listenerId);
    const invites = await this.dataSource.manager.find(StationInvite, {
      where: { invitedByRjId: rj.id },
      order: { createdAt: 'DESC' },
    });
    return invites.map((invite) => ({
      id: invite.id,
      stationName: invite.stationName,
      city: invite.city,
      contactName: invite.contactName,
      contactPhone: invite.contactPhone,
      contactEmail: invite.contactEmail,
      status: invite.status,
      expiresAt: invite.expiresAt,
      createdAt: invite.createdAt,
      // Only the inviting RJ sees this; it is the secret part of the invite link.
      token: invite.status === 'sent' ? invite.token : null,
      stationApplied: invite.stationId !== null,
    }));
  }

  async createInvite(listenerId: string, input: InviteInput) {
    const stationName = clean(input.stationName);
    const contactPhone = clean(input.contactPhone);
    const contactEmail = clean(input.contactEmail)?.toLowerCase() ?? null;

    if (!stationName) {
      throw new BadRequestException('Enter the station name.');
    }
    if (stationName.length > 150) {
      throw new BadRequestException('Station name is too long.');
    }
    if (!contactPhone && !contactEmail) {
      throw new BadRequestException('Give a phone number or email for someone at the station.');
    }
    checkPhone(contactPhone, 'Contact phone');
    if (contactEmail && !EMAIL.test(contactEmail)) {
      throw new BadRequestException('Contact email is not valid.');
    }

    const rj = await this.ownRj(listenerId);

    const duplicate = await this.dataSource.manager
      .createQueryBuilder(StationInvite, 'invite')
      .where('invite.invitedByRjId = :rjId', { rjId: rj.id })
      .andWhere('invite.status = :status', { status: 'sent' })
      .andWhere('lower(invite.stationName) = lower(:name)', { name: stationName })
      .getOne();
    if (duplicate) {
      throw new ConflictException(`You already have an open invite to ${duplicate.stationName}.`);
    }

    const invite = await this.dataSource.manager.save(
      this.dataSource.manager.create(StationInvite, {
        invitedByRjId: rj.id,
        stationName,
        city: clean(input.city),
        contactName: clean(input.contactName),
        contactPhone,
        contactEmail,
        token: randomBytes(24).toString('hex'),
        status: 'sent',
      }),
    );

    return { id: invite.id, stationName: invite.stationName, status: invite.status };
  }

  // ------------------------------------------------------------- programmes

  async listProgrammes(listenerId: string) {
    const rj = await this.ownRj(listenerId);
    const rows = await this.dataSource.manager
      .createQueryBuilder(Programme, 'p')
      .leftJoin(Station, 's', 's.id = p.stationId')
      .leftJoin(StationInvite, 'i', 'i.id = p.stationInviteId')
      .leftJoin(Station, 'os', 'os.id = p.ownerStationId')
      .where(
        'p.createdByRjId = :rjId OR EXISTS (SELECT 1 FROM programme_rjs pr WHERE pr."programmeId" = p.id AND pr."rjId" = :rjId)',
        { rjId: rj.id },
      )
      .select([
        'p.id AS id',
        'p.name AS name',
        'p.slug AS slug',
        'p.startTime AS "startTime"',
        'p.endTime AS "endTime"',
        'p.callInPhone AS "callInPhone"',
        'p.interactionType AS "interactionType"',
        'p.noticeText AS "noticeText"',
        'p.participation AS "participation"',
        'p.participationPrompt AS "participationPrompt"',
        'p.reviewMinutesBefore AS "reviewMinutesBefore"',
        'p.callBack AS "callBack"',
        'p.networkProgrammeId IS NOT NULL AS "isNetwork"',
        'p.isActive AS "isActive"',
        's.name AS "stationName"',
        'i.stationName AS "invitedStationName"',
        'i.status AS "inviteStatus"',
        'p.ownerRjId AS "ownerRjId"',
        'os.name AS "ownerStationName"',
      ])
      .orderBy('p.createdAt', 'DESC')
      .getRawMany<{
        id: string;
        name: string;
        slug: string;
        startTime: string | null;
        endTime: string | null;
        callInPhone: string | null;
        interactionType: 'song' | 'question';
        noticeText: string | null;
        participation: string;
        participationPrompt: string | null;
        reviewMinutesBefore: number;
        callBack: boolean;
        isNetwork: boolean;
        isActive: boolean;
        stationName: string | null;
        invitedStationName: string | null;
        inviteStatus: string | null;
        ownerRjId: string | null;
        ownerStationName: string | null;
      }>();

    const slots = rows.length
      ? await this.dataSource.manager.find(ProgrammeSchedule, {
          where: rows.map((row) => ({ programmeId: row.id, validTo: IsNull() })),
          order: { createdAt: 'ASC' },
        })
      : [];

    return rows.map(({ ownerRjId, ...row }) => ({
      ...row,
      ownedByYou: ownerRjId === rj.id,
      schedule: slots
        .filter((slot) => slot.programmeId === row.id)
        .sort(bySlotOrder)
        .map((slot) => ({
          id: slot.id,
          days: slot.daysOfWeek,
          startTime: slot.startTime.slice(0, 5),
          endTime: slot.endTime.slice(0, 5),
          repeat: slot.isRepeat,
          label: `${describeDays(slot.daysOfWeek)} ${slot.startTime.slice(0, 5)}–${slot.endTime.slice(0, 5)}${slot.isRepeat ? ' (repeat)' : ''}`,
        })),
    }));
  }

  /**
   * Creates a programme owned by the RJ, on their current station or on a
   * station they have invited. The RJ is recorded as host, creator and
   * first owner.
   */
  async createProgramme(listenerId: string, input: ProgrammeInput) {
    const name = clean(input.name);
    const slots = parseSlots(input.schedule);
    const [firstSlot] = [...slots].sort((a, b) =>
      bySlotOrder({ daysOfWeek: a.days, startTime: a.startTime }, { daysOfWeek: b.days, startTime: b.startTime }),
    );
    const callInPhone = clean(input.callInPhone);
    const review = studioSettings(input);
    const stationId = clean(input.stationId);
    const stationInviteId = clean(input.stationInviteId);

    if (!name) {
      throw new BadRequestException('Enter the programme name.');
    }
    if (name.length > 150) {
      throw new BadRequestException('Programme name is too long.');
    }
    if (Boolean(stationId) === Boolean(stationInviteId)) {
      throw new BadRequestException('Choose your station or one of your station invites.');
    }
    checkPhone(callInPhone, 'Call-in number');

    return this.dataSource.transaction(async (manager) => {
      const rj = await this.ownRj(listenerId, manager);

      const [{ owned }] = await manager.query(
        `SELECT count(*)::int AS owned FROM programmes WHERE "createdByRjId" = $1 AND "createdAt" > now() - interval '30 days'`,
        [rj.id],
      );
      if (owned >= 20) throw new BadRequestException('You have added 20 programmes in the last 30 days. Contact the NowRJ team if you need more.');

      if (stationId) {
        const current = await manager.findOne(RjStationAffiliation, {
          where: { rjId: rj.id, leftOn: IsNull() },
        });
        if (!current || current.stationId !== stationId) {
          throw new ForbiddenException('You can only add programmes on your current station.');
        }
        await this.mayAddAt(manager, rj.id, stationId);
      } else {
        const invite = await manager.findOne(StationInvite, {
          where: { id: stationInviteId!, invitedByRjId: rj.id },
        });
        if (!invite || invite.status !== 'sent') {
          throw new ForbiddenException('That station invite is not open.');
        }
      }

      const base =
        name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 140) ||
        'programme';
      let slug = base;
      for (let n = 2; await manager.exists(Programme, { where: { slug } }); n++) {
        slug = `${base}-${n}`;
      }

      const programme = await manager.save(
        manager.create(Programme, {
          name,
          slug,
          rjName: rj.name,
          startTime: firstSlot?.startTime ?? null,
          endTime: firstSlot?.endTime ?? null,
          callInPhone,
          ...review,
          stationId: stationId ?? null,
          stationInviteId: stationInviteId ?? null,
          createdByRjId: rj.id,
          ownerRjId: rj.id,
          ownerStationId: null,
          // Hidden from the public until the RJ is verified.
          isActive: ['verified', 'legacy'].includes(rj.verificationStatus),
        }),
      );

      await manager.save(manager.create(ProgrammeRj, { programmeId: programme.id, rjId: rj.id }));

      for (const slot of slots) {
        await manager.save(
          manager.create(ProgrammeSchedule, {
            programmeId: programme.id,
            daysOfWeek: slot.days,
            startTime: slot.startTime,
            endTime: slot.endTime,
            validFrom: todayInIndia(),
            validTo: null,
            isRepeat: slot.repeat ?? false,
          }),
        );
      }

      await manager.save(
        manager.create(ProgrammeOwnership, {
          programmeId: programme.id,
          ownerRjId: rj.id,
          ownerStationId: null,
          validFrom: new Date(),
          reason: 'created',
          changedByListenerId: listenerId,
        }),
      );

      return { id: programme.id, name: programme.name, slug: programme.slug, isActive: programme.isActive };
    });
  }

  private async assertHost(
    listenerId: string,
    programmeId: string,
    what: string,
    manager: EntityManager = this.dataSource.manager,
  ) {
    const rj = await this.ownRj(listenerId, manager);
    const hosts = await manager.exists(ProgrammeRj, { where: { programmeId, rjId: rj.id } });
    if (!hosts) {
      throw new ForbiddenException(`Only the programme’s hosts can change its ${what}.`);
    }
    const [network] = await manager.query(`SELECT "networkProgrammeId" FROM programmes WHERE id = $1`, [programmeId]);
    if (network?.networkProgrammeId) {
      throw new ForbiddenException('This is a network programme: its name and RJs are set by the network office, and its times by the station.');
    }
    // On a programme a station owns, host rights last only while the RJ still
    // works there: a current, undisputed affiliation with that station, or an
    // active link with its network. A station ends them by disputing the
    // affiliation or removing the RJ from its network.
    const [programme] = await manager.query(`SELECT "ownerStationId" FROM programmes WHERE id = $1`, [programmeId]);
    if (programme?.ownerStationId && !(await this.worksAt(manager, rj.id, programme.ownerStationId))) {
      throw new ForbiddenException(`This programme belongs to a station you no longer work with, so you can't change its ${what}.`);
    }
    return rj;
  }

  /** The RJ currently works with this station: an undisputed current affiliation, or an active network link. */
  private async worksAt(manager: EntityManager, rjId: string, stationId: string) {
    const [row] = await manager.query(
      `SELECT (EXISTS (SELECT 1 FROM rj_station_affiliations a
                        WHERE a."rjId" = $1 AND a."stationId" = $2 AND a."leftOn" IS NULL
                          AND a."verificationStatus" NOT IN ('disputed', 'rejected'))
               OR EXISTS (SELECT 1 FROM org_rjs o JOIN stations s ON s."organisationId" = o."organisationId"
                           WHERE o."rjId" = $1 AND o.status = 'active' AND s.id = $2)) AS ok`,
      [rjId, stationId],
    );
    return Boolean(row?.ok);
  }

  /**
   * An RJ may add programmes at their current station only while the
   * affiliation is not disputed or rejected, and, for a station in a network,
   * only with an active link to that network (its invite).
   */
  private async mayAddAt(manager: EntityManager, rjId: string, stationId: string) {
    const [row] = await manager.query(
      `SELECT o.kind,
              EXISTS (SELECT 1 FROM org_rjs r WHERE r."rjId" = $1 AND r."organisationId" = o.id AND r.status = 'active') AS linked,
              (SELECT a."verificationStatus" FROM rj_station_affiliations a
                WHERE a."rjId" = $1 AND a."stationId" = $2 AND a."leftOn" IS NULL LIMIT 1) AS affiliation
         FROM stations s LEFT JOIN organisations o ON o.id = s."organisationId"
        WHERE s.id = $2`,
      [rjId, stationId],
    );
    if (row?.affiliation === 'disputed' || row?.affiliation === 'rejected') {
      throw new ForbiddenException('The station has not confirmed that you work there, so you cannot add programmes to it.');
    }
    if (row?.kind === 'network' && !row.linked) {
      throw new ForbiddenException("This station is part of a network. Ask its head office for an RJ invite before adding programmes.");
    }
  }

  /**
   * A programme still waiting on a station invite can be moved onto the RJ's
   * current (verified) station, e.g. when the station joined through another
   * invite. Only the RJ who owns the programme can do this.
   */
  async moveToCurrentStation(listenerId: string, programmeId: string) {
    return this.dataSource.transaction(async (manager) => {
      const rj = await this.ownRj(listenerId, manager);
      const programme = await manager.findOneBy(Programme, { id: programmeId });
      if (!programme || programme.ownerRjId !== rj.id) {
        throw new ForbiddenException('Only the RJ who owns this programme can move it.');
      }
      if (programme.stationId) {
        throw new ConflictException('This programme is already on a station.');
      }
      const current = await manager.findOne(RjStationAffiliation, {
        where: { rjId: rj.id, leftOn: IsNull() },
      });
      const station = current
        ? await manager.findOneBy(Station, {
            id: current.stationId,
            isActive: true,
            verificationStatus: In(['verified', 'legacy']),
          })
        : null;
      if (!station) {
        throw new BadRequestException('Set your current station first. It must be on NowRJ.');
      }
      await this.mayAddAt(manager, rj.id, station.id);
      await manager.update(Programme, { id: programme.id }, { stationId: station.id });
      return { id: programme.id, stationName: station.name };
    });
  }

  /** Hosting RJs may change a programme's call-in number. */
  async updateCallIn(listenerId: string, programmeId: string, callInPhoneInput: string | null | undefined) {
    const callInPhone = clean(callInPhoneInput);
    checkPhone(callInPhone, 'Call-in number');
    await this.assertHost(listenerId, programmeId, 'call-in number');
    await this.dataSource.manager.update(Programme, { id: programmeId }, { callInPhone });
    return { id: programmeId, callInPhone };
  }

  /**
   * Saves the whole programme form at once: name, call-in number and the full
   * list of weekly time slots. Slots that are unchanged stay as they are;
   * removed ones stop from today; new ones start today.
   */
  async updateProgramme(
    listenerId: string,
    programmeId: string,
    input: {
      name?: string;
      callInPhone?: string | null;
      schedule?: SlotInput[];
      interactionType?: string;
      noticeText?: string | null;
      participation?: unknown;
      participationPrompt?: unknown;
      reviewMinutesBefore?: unknown;
      callBack?: unknown;
      confirmDrop?: unknown;
    },
  ) {
    const settings = { ...programmeSettings(input), ...participationSettings(input), ...studioSettings(input) };
    const name = input.name === undefined ? undefined : clean(input.name);
    if (name !== undefined) {
      if (!name) throw new BadRequestException('Enter the programme name.');
      if (name.length > 150) throw new BadRequestException('Programme name is too long.');
    }
    const callInPhone = input.callInPhone === undefined ? undefined : clean(input.callInPhone);
    if (callInPhone !== undefined) checkPhone(callInPhone, 'Call-in number');
    const slots = input.schedule === undefined ? undefined : parseSlots(input.schedule);
    if (slots && !slots.length) throw new BadRequestException('Keep at least one time slot.');

    return this.dataSource.transaction(async (manager) => {
      await this.assertHost(listenerId, programmeId, 'details', manager);
      const programme = await manager.findOneByOrFail(Programme, { id: programmeId });

      if (name !== undefined && name !== programme.name) {
        await writeAudit(manager, listenerId, 'programme.renamed', 'programme', programmeId, { from: programme.name, to: name });
        programme.name = name;
      }
      if (callInPhone !== undefined) programme.callInPhone = callInPhone;
      Object.assign(programme, settings);
      await manager.save(programme);

      if (slots) await this.replaceSlots(manager, listenerId, programmeId, slots, input.confirmDrop === true);
      return {
        id: programme.id,
        name: programme.name,
        callInPhone: programme.callInPhone,
        interactionType: programme.interactionType,
        noticeText: programme.noticeText,
        participation: programme.participation,
        participationPrompt: programme.participationPrompt,
        reviewMinutesBefore: programme.reviewMinutesBefore,
        callBack: programme.callBack,
      };
    });
  }

  /**
   * Replaces a programme's weekly slots. Unchanged slots stay (a changed
   * repeat mark is updated in place); removed ones stop from today; new ones
   * start today. Refuses to drop shows with things attached unless confirmed.
   * The caller checks who may do this.
   */
  async replaceSlots(manager: EntityManager, listenerId: string, programmeId: string, slots: Slot[], confirmDrop: boolean) {
    await this.guardDrop(manager, listenerId, programmeId, slots, confirmDrop);
    const same = (a: { days: number[]; startTime: string; endTime: string }, b: ProgrammeSchedule) =>
      a.startTime === b.startTime.slice(0, 5) &&
      a.endTime === b.endTime.slice(0, 5) &&
      a.days.join(',') === [...b.daysOfWeek].sort((x, y) => x - y).join(',');
    const current = await manager.find(ProgrammeSchedule, { where: { programmeId, validTo: IsNull() } });
    const today = todayInIndia();

    for (const old of current) {
      const match = slots.find((s) => same(s, old));
      if (!match) {
        if (old.validFrom >= today) {
          await manager.delete(ProgrammeSchedule, { id: old.id });
        } else {
          old.validTo = dayBefore(today);
          await manager.save(old);
        }
      } else if ((match.repeat ?? false) !== old.isRepeat) {
        await manager.update(ProgrammeSchedule, { id: old.id }, { isRepeat: match.repeat ?? false });
      }
    }
    for (const slot of slots.filter((s) => !current.some((c) => same(s, c)))) {
      await manager.save(
        manager.create(ProgrammeSchedule, {
          programmeId,
          daysOfWeek: slot.days,
          startTime: slot.startTime,
          endTime: slot.endTime,
          validFrom: today,
          validTo: null,
          isRepeat: slot.repeat ?? false,
        }),
      );
    }
    await this.syncProgrammeTimes(manager, programmeId);
  }

  /**
   * Upcoming shows of this programme that a schedule change would remove
   * (they no longer match a slot in `keep`), and what is attached to them:
   * approved ads, polls, recording airings and listener messages. Removing
   * a show removes those too, so the RJ must confirm, and it is logged.
   */
  private async droppedShows(manager: EntityManager, programmeId: string, keep: { days: number[]; startTime: string }[]) {
    const rows: { id: string; dow: number; hm: string; ads: number; polls: number; airings: number; messages: number }[] = await manager.query(
      `SELECT o.id,
              extract(isodow FROM o."originalStartsAt" AT TIME ZONE 'Asia/Kolkata')::int AS dow,
              to_char(o."originalStartsAt" AT TIME ZONE 'Asia/Kolkata', 'HH24:MI') AS hm,
              (SELECT count(*)::int FROM ads a WHERE a."showOccurrenceId" = o.id AND a.status = 'approved') AS ads,
              (SELECT count(*)::int FROM polls p WHERE p."showOccurrenceId" = o.id) AS polls,
              (SELECT count(*)::int FROM recording_airings ra WHERE ra."showOccurrenceId" = o.id) AS airings,
              (SELECT count(*)::int FROM song_requests r WHERE r."showOccurrenceId" = o.id) AS messages
         FROM show_occurrences o
        WHERE o."programmeId" = $1 AND o.status = 'scheduled' AND o."startsAt" > now()`,
      [programmeId],
    );
    const dropped = rows.filter((r) => !keep.some((k) => k.days.includes(r.dow) && k.startTime.slice(0, 5) === r.hm));
    const total = { shows: dropped.length, ads: 0, polls: 0, airings: 0, messages: 0 };
    for (const r of dropped) {
      total.ads += r.ads;
      total.polls += r.polls;
      total.airings += r.airings;
      total.messages += r.messages;
    }
    return total;
  }

  /** Refuses (409) a change that would silently remove booked items, unless confirmed; logs it when confirmed. */
  private async guardDrop(
    manager: EntityManager,
    listenerId: string,
    programmeId: string,
    keep: { days: number[]; startTime: string }[],
    confirmed: boolean,
  ) {
    const d = await this.droppedShows(manager, programmeId, keep);
    const attached = d.ads + d.polls + d.airings + d.messages;
    if (!attached) return;
    if (!confirmed) {
      const parts = [
        d.ads ? `${d.ads} approved ad${d.ads === 1 ? '' : 's'}` : '',
        d.polls ? `${d.polls} poll${d.polls === 1 ? '' : 's'}` : '',
        d.airings ? `${d.airings} recording airing${d.airings === 1 ? '' : 's'}` : '',
        d.messages ? `${d.messages} listener message${d.messages === 1 ? '' : 's'}` : '',
      ].filter(Boolean);
      throw new ConflictException(
        `This change removes ${d.shows} upcoming show${d.shows === 1 ? '' : 's'} with ${parts.join(', ')}. They will be deleted. Save again to confirm, or tell the station first.`,
      );
    }
    await writeAudit(manager, listenerId, 'programme.schedule_change_dropped', 'programme', programmeId, d);
  }

  /** Keeps programmes.startTime/endTime (used by older pages) on the first current slot in weekday order. */
  private async syncProgrammeTimes(manager: EntityManager, programmeId: string) {
    const [first] = (
      await manager.find(ProgrammeSchedule, { where: { programmeId, validTo: IsNull() } })
    ).sort(bySlotOrder);
    await manager.update(
      Programme,
      { id: programmeId },
      { startTime: first?.startTime ?? null, endTime: first?.endTime ?? null },
    );
  }

  /** Adds a time slot from today. It may not overlap the programme's current slots. */
  async addSlot(listenerId: string, programmeId: string, input: SlotInput) {
    const [slot] = parseSlots([input ?? {}]);

    return this.dataSource.transaction(async (manager) => {
      await this.assertHost(listenerId, programmeId, 'schedule', manager);
      const current = await manager.find(ProgrammeSchedule, {
        where: { programmeId, validTo: IsNull() },
      });
      const clash = current.find((other) =>
        slotsOverlap(slot, {
          days: other.daysOfWeek,
          startTime: other.startTime.slice(0, 5),
          endTime: other.endTime.slice(0, 5),
        }),
      );
      if (clash) {
        throw new ConflictException(
          `This overlaps ${describeDays(clash.daysOfWeek)} ${clash.startTime.slice(0, 5)}–${clash.endTime.slice(0, 5)}. Remove that slot first.`,
        );
      }

      const saved = await manager.save(
        manager.create(ProgrammeSchedule, {
          programmeId,
          daysOfWeek: slot.days,
          startTime: slot.startTime,
          endTime: slot.endTime,
          validFrom: todayInIndia(),
          validTo: null,
          isRepeat: slot.repeat ?? false,
        }),
      );
      await this.syncProgrammeTimes(manager, programmeId);
      return { id: saved.id, label: `${describeDays(slot.days)} ${slot.startTime}–${slot.endTime}` };
    });
  }

  /**
   * Stops a time slot from today. A slot added today is simply removed;
   * an older one is kept as history with yesterday as its last day.
   */
  async endSlot(listenerId: string, programmeId: string, slotId: string, confirmDrop = false) {
    return this.dataSource.transaction(async (manager) => {
      await this.assertHost(listenerId, programmeId, 'schedule', manager);
      const slot = await manager.findOne(ProgrammeSchedule, {
        where: { id: slotId, programmeId, validTo: IsNull() },
      });
      if (!slot) {
        throw new NotFoundException('Time slot not found.');
      }
      const others = await manager.find(ProgrammeSchedule, { where: { programmeId, validTo: IsNull() } });
      await this.guardDrop(
        manager,
        listenerId,
        programmeId,
        others.filter((o) => o.id !== slot.id).map((o) => ({ days: o.daysOfWeek, startTime: o.startTime })),
        confirmDrop,
      );

      const today = todayInIndia();
      if (slot.validFrom >= today) {
        await manager.delete(ProgrammeSchedule, { id: slot.id });
      } else {
        slot.validTo = dayBefore(today);
        await manager.save(slot);
      }
      await this.syncProgrammeTimes(manager, programmeId);
      return { id: slot.id, ended: true };
    });
  }
}
