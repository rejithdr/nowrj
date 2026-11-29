import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { districtParam } from '../districts/district-list';
import type { Request, Response } from 'express';
import { ensureDeviceId, readDeviceId, signedInId, type Actor } from '../device';
import { DataSource } from 'typeorm';
import { HOUR, limit } from '../rate-limit';
import { recordStep } from '../pilot/steps';
import { ShowsService } from './shows.service';
import { EngagementService } from './engagement.service';
import { SongRequestsService } from './song-requests.service';
import { ShowChangesService } from './show-changes.service';
import type { SongRequestInput } from './song-requests.service';
import type { ReactionType } from './shows.service';

function listenerId(req: Request): string {
  if (!req.isAuthenticated()) {
    throw new UnauthorizedException('Please sign in first.');
  }
  return (req.user as { id: string }).id;
}

/** The signed-in listener, or this phone when signed out (sets the device cookie if needed). */
function actorFor(req: Request, res: Response): Actor {
  const signedIn = signedInId(req);
  return signedIn ? { listenerId: signedIn, deviceId: null } : { listenerId: null, deviceId: ensureDeviceId(req, res) };
}

function reactionType(type: string | undefined): ReactionType {
  if (type !== 'like' && type !== 'fire') {
    throw new BadRequestException('Reaction type must be like or fire.');
  }
  return type;
}

@Controller('shows')
export class ShowsController {
  constructor(
    private readonly shows: ShowsService,
    private readonly engagement: EngagementService,
    private readonly songRequests: SongRequestsService,
    private readonly changes: ShowChangesService,
    private readonly dataSource: DataSource,
  ) {}

  /** The programme's next 7 days of shows, for hosts and the owning station. */
  @Get('changes/:programmeId')
  upcomingShows(@Req() req: Request, @Param('programmeId', ParseUUIDPipe) programmeId: string) {
    return this.changes.upcoming(listenerId(req), programmeId);
  }

  @Post('changes/:programmeId/cancel')
  cancelShow(
    @Req() req: Request,
    @Param('programmeId', ParseUUIDPipe) programmeId: string,
    @Body() body: { originalStartsAt?: string; reason?: string },
  ) {
    return this.changes.cancel(listenerId(req), programmeId, body ?? {});
  }

  @Post('changes/:programmeId/move')
  moveShow(
    @Req() req: Request,
    @Param('programmeId', ParseUUIDPipe) programmeId: string,
    @Body() body: { originalStartsAt?: string; startTime?: string; endTime?: string; reason?: string },
  ) {
    return this.changes.move(listenerId(req), programmeId, body ?? {});
  }

  @Post('changes/:programmeId/restore')
  restoreShow(
    @Req() req: Request,
    @Param('programmeId', ParseUUIDPipe) programmeId: string,
    @Body() body: { originalStartsAt?: string },
  ) {
    return this.changes.restore(listenerId(req), programmeId, body ?? {});
  }

  /** The signed-in RJ's request queue for live and upcoming shows. */
  @Get('song-requests/rj')
  rjSongRequests(@Req() req: Request) {
    return this.songRequests.forRj(listenerId(req));
  }

  /** A station's queue of requests or questions, for its approved representatives. */
  @Get('song-requests/station/:stationId')
  stationSongRequests(@Req() req: Request, @Param('stationId', ParseUUIDPipe) stationId: string) {
    return this.songRequests.forStation(listenerId(req), stationId);
  }

  /** At the review: plan a request for a 15-minute part of the show, or take the plan back. */
  @Patch('song-requests/:requestId/pick')
  pick(@Req() req: Request, @Param('requestId', ParseUUIDPipe) requestId: string, @Body() body: { slot?: unknown }) {
    return this.songRequests.pick(listenerId(req), requestId, body?.slot ?? null);
  }

  /** "Going on air soon": tell the listener it is coming up. */
  @Patch('song-requests/:requestId/on-air-soon')
  onAirSoon(@Req() req: Request, @Param('requestId', ParseUUIDPipe) requestId: string, @Body() body: { minutes?: unknown }) {
    return this.songRequests.onAirSoon(listenerId(req), requestId, body?.minutes ?? null);
  }

  @Patch('song-requests/:requestId')
  setSongRequestStatus(
    @Req() req: Request,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: { status?: string },
  ) {
    return this.songRequests.setStatus(listenerId(req), requestId, body?.status);
  }

  @Post(':id/song-requests')
  async requestSong(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: SongRequestInput) {
    const created = await this.songRequests.create(listenerId(req), id, body ?? {});
    await recordStep(this.dataSource.manager, req, 'message', { showId: id });
    return created;
  }

  @Get(':id/song-requests/mine')
  mySongRequests(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.songRequests.mine(listenerId(req), id);
  }

  /** A tap on the show's Call button. Works signed out (device id) or signed in. */
  @Post(':id/call-tap')
  async callTap(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { deviceId?: string },
  ) {
    const signedIn = req.isAuthenticated() ? (req.user as { id: string }).id : null;
    limit(req, 'call', 120, HOUR);
    // The phone's id comes from the NowRJ cookie, not from the request body.
    const result = await this.engagement.recordCallTap(id, signedIn, signedIn ? null : ensureDeviceId(req, res));
    await recordStep(this.dataSource.manager, req, 'tap', { showId: id });
    return result;
  }

  @Get('engagement/rj')
  rjEngagement(@Req() req: Request) {
    return this.engagement.forRj(listenerId(req));
  }

  @Get('engagement/station/:stationId')
  stationEngagement(@Req() req: Request, @Param('stationId', ParseUUIDPipe) stationId: string) {
    return this.engagement.forStation(listenerId(req), stationId);
  }

  /** Live now, next 24 hours, and last 24 hours. Public. */
  @Get('now')
  now(@Query('district') district?: string) {
    return this.shows.getNow(new Date(), districtParam(district));
  }

  /** ?ids=a,b,c → which of those shows the signed-in listener reacted to. */
  @Get('reactions/status')
  status(@Req() req: Request, @Query('ids') ids?: string) {
    const signedIn = signedInId(req);
    const device = readDeviceId(req);
    const actor: Actor | null = signedIn
      ? { listenerId: signedIn, deviceId: null }
      : device
        ? { listenerId: null, deviceId: device }
        : null;
    return this.shows.reactionStatus(actor, ids);
  }

  /** Like / Fire. Works signed out too: counted once per phone (device cookie). */
  @Post(':id/reactions')
  async react(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('type') type?: string,
  ) {
    limit(req, 'react', 300, HOUR);
    if (!signedInId(req)) limit(req, `react:${id}`, 40, HOUR);
    const result = await this.shows.setReaction(actorFor(req, res), id, reactionType(type), true);
    await recordStep(this.dataSource.manager, req, 'tap', { showId: id, res });
    return result;
  }

  @Delete(':id/reactions')
  unreact(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('type') type?: string,
  ) {
    return this.shows.setReaction(actorFor(req, res), id, reactionType(type), false);
  }
}
