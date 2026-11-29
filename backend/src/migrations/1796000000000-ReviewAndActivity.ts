import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Patch 0040: the RJ's review time before each show, picks with a planned
 * 15-minute slot, "Going on air soon", share links for a listener's moment,
 * and when a listener last looked at My activity.
 */
export class ReviewAndActivity1796000000000 implements MigrationInterface {
  name = 'ReviewAndActivity1796000000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "programmes" ADD "reviewMinutesBefore" smallint NOT NULL DEFAULT 60`);
    await q.query(
      `ALTER TABLE "programmes" ADD CONSTRAINT "CHK_programmes_review" CHECK ("reviewMinutesBefore" IN (0, 15, 30, 45, 60, 90, 120, 180))`,
    );
    await q.query(`ALTER TABLE "song_requests" ADD "plannedSlot" smallint`);
    await q.query(`ALTER TABLE "song_requests" ADD "pickedAt" TIMESTAMP WITH TIME ZONE`);
    await q.query(`ALTER TABLE "song_requests" ADD "goingOnAirAt" TIMESTAMP WITH TIME ZONE`);
    await q.query(`ALTER TABLE "song_requests" ADD "goingOnAirIn" smallint`);
    await q.query(`ALTER TABLE "song_requests" ADD "shareCode" character varying(16)`);
    await q.query(`CREATE UNIQUE INDEX "UQ_song_requests_share" ON "song_requests" ("shareCode") WHERE "shareCode" IS NOT NULL`);
    await q.query(
      `ALTER TABLE "song_requests" ADD CONSTRAINT "CHK_song_requests_slot" CHECK ("plannedSlot" IS NULL OR "plannedSlot" BETWEEN 0 AND 95)`,
    );
    await q.query(
      `ALTER TABLE "song_requests" ADD CONSTRAINT "CHK_song_requests_soon" CHECK ("goingOnAirIn" IS NULL OR "goingOnAirIn" IN (0, 5, 10))`,
    );
    await q.query(`ALTER TABLE "listeners" ADD "activitySeenAt" TIMESTAMP WITH TIME ZONE`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "listeners" DROP COLUMN "activitySeenAt"`);
    await q.query(`ALTER TABLE "song_requests" DROP CONSTRAINT "CHK_song_requests_soon"`);
    await q.query(`ALTER TABLE "song_requests" DROP CONSTRAINT "CHK_song_requests_slot"`);
    await q.query(`DROP INDEX "UQ_song_requests_share"`);
    for (const c of ['shareCode', 'goingOnAirIn', 'goingOnAirAt', 'pickedAt', 'plannedSlot']) {
      await q.query(`ALTER TABLE "song_requests" DROP COLUMN "${c}"`);
    }
    await q.query(`ALTER TABLE "programmes" DROP CONSTRAINT "CHK_programmes_review"`);
    await q.query(`ALTER TABLE "programmes" DROP COLUMN "reviewMinutesBefore"`);
  }
}
