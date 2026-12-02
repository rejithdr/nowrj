import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('stations')
export class Station {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 100, unique: true })
  slug: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  city: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  state: string | null;

  /** 'national' or 'local'; an input to the ad rate card. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  reach: 'national' | 'local' | null;

  /** City category for the ad rate card (categories still to be defined). */
  @Column({ type: 'varchar', length: 30, nullable: true })
  cityType: string | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  /** The ads switch: only NowRJ Super Admin turns it on (decision 7). */
  @Column({ type: 'boolean', default: false })
  adsEnabled: boolean;

  /** District ids this station reaches (see districts/district-list.ts). Null: not chosen yet, shown everywhere. */
  @Column({ type: 'text', array: true, nullable: true })
  districts: string[] | null;

  /** The organisation (network or standalone) this station belongs to. */
  @Column({ type: 'uuid', nullable: true })
  organisationId: string | null;

  /** 'legacy' for stations added before onboarding; 'pending' until a Super Admin verifies. */
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  verificationStatus: 'pending' | 'verified' | 'rejected' | 'legacy';

  @Column({ type: 'uuid', nullable: true })
  createdByListenerId: string | null;

  /** Private: for the NowRJ team only, never shown publicly. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  contactPhone: string | null;

  /** Private: for the NowRJ team only, never shown publicly. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  contactEmail: string | null;

  /** Instagram handle, without the @. */
  @Column({ type: 'varchar', length: 30, nullable: true })
  instagram: string | null;

  /** Shown to listeners, e.g. "94.3 FM". */
  @Column({ type: 'varchar', length: 20, nullable: true })
  frequency: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
