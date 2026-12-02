import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import { assertStationAccess } from '../orgs/access';
import { writeAudit } from '../onboarding/helpers';
import { readFrequency, readInstagram } from './social-rules';

function signedIn(req: Request): string {
  if (!req.isAuthenticated()) throw new UnauthorizedException('Please sign in first.');
  return (req.user as { id: string }).id;
}

/** What listeners see about a station: its frequency and Instagram. Staff with Programmes edit change them. */
@Controller('stations/:stationId/listener-details')
export class StationDetailsController {
  constructor(private readonly dataSource: DataSource) {}

  @Get()
  async get(@Req() req: Request, @Param('stationId', ParseUUIDPipe) stationId: string) {
    await assertStationAccess(this.dataSource.manager, signedIn(req), stationId, 'programmes', 'view');
    const [row] = await this.dataSource.query(`SELECT frequency, instagram FROM stations WHERE id = $1`, [stationId]);
    if (!row) throw new NotFoundException('Station not found.');
    return row;
  }

  @Patch()
  async set(@Req() req: Request, @Param('stationId', ParseUUIDPipe) stationId: string, @Body() body: { frequency?: unknown; instagram?: unknown }) {
    const actor = signedIn(req);
    await assertStationAccess(this.dataSource.manager, actor, stationId, 'programmes', 'edit');
    const changes: Record<string, string | null> = {};
    if (body?.frequency !== undefined) {
      const f = readFrequency(body.frequency);
      if ('error' in f) throw new BadRequestException(f.error);
      changes.frequency = f.frequency;
    }
    if (body?.instagram !== undefined) {
      const ig = readInstagram(body.instagram);
      if ('error' in ig) throw new BadRequestException(ig.error);
      changes.instagram = ig.instagram;
    }
    if (Object.keys(changes).length) {
      await this.dataSource.transaction(async (m) => {
        const sets = Object.keys(changes).map((k, i) => `"${k}" = $${i + 2}`).join(', ');
        await m.query(`UPDATE stations SET ${sets} WHERE id = $1`, [stationId, ...Object.values(changes)]);
        await writeAudit(m, actor, 'station.listener_details', 'station', stationId, changes);
      });
    }
    const [row] = await this.dataSource.query(`SELECT frequency, instagram FROM stations WHERE id = $1`, [stationId]);
    return row;
  }
}
