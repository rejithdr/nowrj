import { Controller, Delete, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import { VISIBLE_PROGRAMME } from '../orgs/visibility';

function signedIn(req: Request): string {
  if (!req.isAuthenticated()) throw new UnauthorizedException('Please sign in first.');
  return (req.user as { id: string }).id;
}

/** Following a programme (RJs are followed through /follows/:rjId), and everything a listener follows. */
@Injectable()
export class ProgrammeFollowsService {
  constructor(private readonly dataSource: DataSource) {}

  async follow(listenerId: string, programmeId: string) {
    const [p] = await this.dataSource.query(
      `SELECT p.id FROM programmes p WHERE p.id = $1 AND p."isActive" = true AND ${VISIBLE_PROGRAMME()}`,
      [programmeId],
    );
    if (!p) throw new NotFoundException('Programme not found.');
    await this.dataSource.query(
      `INSERT INTO programme_follows ("listenerId", "programmeId") VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [listenerId, programmeId],
    );
    return { following: true };
  }

  async unfollow(listenerId: string, programmeId: string) {
    await this.dataSource.query(`DELETE FROM programme_follows WHERE "listenerId" = $1 AND "programmeId" = $2`, [listenerId, programmeId]);
    return { following: false };
  }

  /** The RJs and programmes this listener follows (ids), for show cards and the Following row. */
  async mine(listenerId: string) {
    const [rjs, programmes] = await Promise.all([
      this.dataSource.query(`SELECT "rjId" FROM follows WHERE "listenerId" = $1`, [listenerId]),
      this.dataSource.query(`SELECT "programmeId" FROM programme_follows WHERE "listenerId" = $1`, [listenerId]),
    ]);
    return {
      rjIds: (rjs as { rjId: string }[]).map((r) => r.rjId),
      programmeIds: (programmes as { programmeId: string }[]).map((p) => p.programmeId),
    };
  }
}

@Controller('follows')
export class ProgrammeFollowsController {
  constructor(private readonly follows: ProgrammeFollowsService) {}

  @Get('mine')
  mine(@Req() req: Request) {
    return this.follows.mine(signedIn(req));
  }

  @Post('programme/:programmeId')
  follow(@Req() req: Request, @Param('programmeId', ParseUUIDPipe) programmeId: string) {
    return this.follows.follow(signedIn(req), programmeId);
  }

  @Delete('programme/:programmeId')
  unfollow(@Req() req: Request, @Param('programmeId', ParseUUIDPipe) programmeId: string) {
    return this.follows.unfollow(signedIn(req), programmeId);
  }
}
