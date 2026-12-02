
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Station } from './station.entity';

@Entity('programmes')
export class Programme {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 150, unique: true })
  slug: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  rjName: string | null;

  @Column({ type: 'time', nullable: true })
  startTime: string | null;

  @Column({ type: 'time', nullable: true })
  endTime: string | null;

  /** Live-show call-in number; editable by the hosting RJs and the owning station. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  callInPhone: string | null;

  /** What listeners send: song requests (default) or questions. */
  @Column({ type: 'varchar', length: 20, default: 'song' })
  interactionType: 'song' | 'question';

  /** Notice shown above the question box; null means the default health notice. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  noticeText: string | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  /** Set when the NowRJ team hides the programme (moderation); nothing else clears it. */
  @Column({ type: 'timestamptz', nullable: true })
  hiddenAt: Date | null;

  /** The station it airs on; empty while it waits on a station invite. */
  @ManyToOne(() => Station, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'stationId' })
  station: Station | null;

  @Column({ type: 'uuid', nullable: true })
  stationId: string | null;

  @Column({ type: 'uuid', nullable: true })
  stationInviteId: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdByRjId: string | null;

  /** Current owner: exactly one of ownerRjId / ownerStationId is set. */
  @Column({ type: 'uuid', nullable: true })
  ownerRjId: string | null;

  @Column({ type: 'uuid', nullable: true })
  ownerStationId: string | null;

  /** Set on a station's copy of a network programme; name and RJs come from it. */
  @Column({ type: 'uuid', nullable: true })
  networkProgrammeId: string | null;

  /** Whether listeners can ask to take part, nominate someone, both, or neither. */
  @Column({ type: 'varchar', length: 10, default: 'off' })
  participation: 'off' | 'take_part' | 'nominate' | 'both';

  @Column({ type: 'varchar', length: 200, nullable: true })
  participationPrompt: string | null;

  /** The RJ reviews listener requests this many minutes before each show (0 = no set review time). */
  @Column({ type: 'smallint', default: 60 })
  reviewMinutesBefore: number;

  /** Listeners can ask the studio to call them back during a show. */
  @Column({ type: 'boolean', default: false })
  callBack: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
