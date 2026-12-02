import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Patch 0042: listeners ask for a call back during a show (when the
 * programme allows it), follow programmes as well as RJs, and RJs and
 * stations show their Instagram; stations show their frequency.
 */
export class CallBacksFollowsInstagram1796100000000 implements MigrationInterface {
  name = 'CallBacksFollowsInstagram1796100000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "programmes" ADD "callBack" boolean NOT NULL DEFAULT false`);
    await q.query(`
      CREATE TABLE "call_backs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "showOccurrenceId" uuid NOT NULL REFERENCES "show_occurrences"("id") ON DELETE CASCADE,
        "programmeId" uuid NOT NULL REFERENCES "programmes"("id") ON DELETE CASCADE,
        "stationId" uuid REFERENCES "stations"("id") ON DELETE SET NULL,
        "listenerId" uuid NOT NULL REFERENCES "listeners"("id") ON DELETE CASCADE,
        "phone" text,
        "note" character varying(200),
        "status" character varying(12) NOT NULL DEFAULT 'new',
        "handledByListenerId" uuid REFERENCES "listeners"("id") ON DELETE SET NULL,
        "handledAt" TIMESTAMP WITH TIME ZONE,
        "phoneClearedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_call_backs" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_call_backs_status" CHECK ("status" IN ('new', 'called', 'no_answer', 'done', 'cancelled'))
      )`);
    await q.query(`CREATE UNIQUE INDEX "UQ_call_backs_open" ON "call_backs" ("showOccurrenceId", "listenerId") WHERE "status" <> 'cancelled'`);
    await q.query(`CREATE INDEX "IDX_call_backs_station_listener" ON "call_backs" ("stationId", "listenerId")`);
    await q.query(`CREATE INDEX "IDX_call_backs_programme_listener" ON "call_backs" ("programmeId", "listenerId")`);

    await q.query(`
      CREATE TABLE "programme_follows" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "listenerId" uuid NOT NULL REFERENCES "listeners"("id") ON DELETE CASCADE,
        "programmeId" uuid NOT NULL REFERENCES "programmes"("id") ON DELETE CASCADE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_programme_follows" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_programme_follows" UNIQUE ("listenerId", "programmeId")
      )`);
    await q.query(`CREATE INDEX "IDX_programme_follows_programme" ON "programme_follows" ("programmeId")`);

    await q.query(`ALTER TABLE "rjs" ADD "instagram" character varying(30)`);
    await q.query(`ALTER TABLE "stations" ADD "instagram" character varying(30)`);
    await q.query(`ALTER TABLE "stations" ADD "frequency" character varying(20)`);
    // Speeds up "call taps by this listener at this station".
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_engagement_events_listener_type" ON "engagement_events" ("listenerId", "type")`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS "IDX_engagement_events_listener_type"`);
    await q.query(`ALTER TABLE "stations" DROP COLUMN "frequency"`);
    await q.query(`ALTER TABLE "stations" DROP COLUMN "instagram"`);
    await q.query(`ALTER TABLE "rjs" DROP COLUMN "instagram"`);
    await q.query(`DROP TABLE "programme_follows"`);
    await q.query(`DROP TABLE "call_backs"`);
    await q.query(`ALTER TABLE "programmes" DROP COLUMN "callBack"`);
  }
}
