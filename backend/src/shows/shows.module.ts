import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ShowOccurrence } from '../show-occurrence.entity';
import { ShowOccurrenceHost } from '../show-occurrence-host.entity';
import { ShowsController } from './shows.controller';
import { ShowsService } from './shows.service';
import { EngagementService } from './engagement.service';
import { SongRequestsService } from './song-requests.service';
import { ShowChangesService } from './show-changes.service';
import { ScheduleException } from '../schedule-exception.entity';
import { SongRequest } from '../song-request.entity';
import { EngagementEvent } from '../engagement-event.entity';
import { ActivityController, ActivityService, CalendarController, MomentController } from './activity';
import { CallBacksController, CallBacksService } from './call-backs';

@Module({
  imports: [TypeOrmModule.forFeature([ShowOccurrence, ShowOccurrenceHost, EngagementEvent, SongRequest, ScheduleException])],
  controllers: [ShowsController, ActivityController, CalendarController, MomentController, CallBacksController],
  providers: [ShowsService, EngagementService, SongRequestsService, ShowChangesService, ActivityService, CallBacksService],
  exports: [ShowsService],
})
export class ShowsModule {}
