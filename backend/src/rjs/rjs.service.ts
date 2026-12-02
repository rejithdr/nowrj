import { readInstagram } from '../pages/social-rules';

import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Rj } from '../rj.entity';
import { DataSource, In, Repository } from 'typeorm';
import { writeAudit } from '../onboarding/helpers';
import { Listener } from '../listener.entity';
import { Programme } from '../programme.entity';
import { activateRjReferral, recordRjReferral } from '../referrals/referral-rules';

@Injectable()
export class RjsService {
  constructor(
    @InjectRepository(Rj)
    private readonly rjRepository: Repository<Rj>,
    private readonly dataSource: DataSource,
  ) {}
  async findOwnProfile(listenerId: string) {
    return this.rjRepository.findOne({
      where: {
        ownerListener: { id: listenerId },
      },
    });
  }
    async registerOwnProfile(
    listenerId: string,
    data: {
      name: string;
      phone?: string | null;
      photoUrl?: string | null;
      referralCode?: string | null;
    },
  ) {
    if (!data.name?.trim()) {
      throw new BadRequestException('RJ name is required.');
    }

    const existing = await this.findOwnProfile(listenerId);

    if (existing) {
      throw new ConflictException(
        'This account already has an RJ profile.',
      );
    }

    const baseSlug = data.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 70) || 'rj';

    let slug = baseSlug;
    let suffix = 2;

    while (await this.rjRepository.findOne({ where: { slug } })) {
      slug = `${baseSlug}-${suffix}`;
      suffix++;
    }

    const rj = this.rjRepository.create({
      name: data.name.trim(),
      slug,
      phone: data.phone?.trim() || null,
      // Photos come only from the photo upload (checked and served by NowRJ), never a typed link.
      photoUrl: null,
    ownerListener: { id: listenerId } as Listener,
      stationId: null,
      isActive: false,
      verificationStatus: 'pending',
    });

    const saved = await this.rjRepository.save(rj);

    // Credit the RJ whose link brought this person in (never blocks registration).
    try {
      await recordRjReferral(this.rjRepository.manager, listenerId, saved.id, data.referralCode);
    } catch (error) {
      console.error('Could not record RJ referral', error);
    }

    return saved;
  }

  async updateOwnProfile(
    listenerId: string,
    data: {
      name?: string;
      phone?: string | null;
      photoUrl?: string | null;
      instagram?: string | null;
    },
  ) {
    const rj = await this.findOwnProfile(listenerId);

    if (!rj) {
      throw new NotFoundException('RJ profile not found.');
    }

    const oldName = rj.name;
    if (data.name !== undefined) {
      const name = (data.name ?? '').trim().replace(/\s+/g, ' ');
      if (name.length < 2 || name.length > 60) {
        throw new BadRequestException('RJ name must be 2 to 60 characters.');
      }

      rj.name = name;
    }

    if (data.phone !== undefined) {
      rj.phone = data.phone?.trim() || null;
    }

    if (data.instagram !== undefined) {
      const ig = readInstagram(data.instagram);
      if ('error' in ig) throw new BadRequestException(ig.error);
      rj.instagram = ig.instagram;
    }

    // photoUrl is ignored here: it is set only by the photo upload (rj-photos.ts),
    // so an RJ cannot point listeners' browsers at another site.

    if (rj.name === oldName) {
      return this.rjRepository.save(rj);
    }

    // A new name: update the host name shown on this RJ's programmes and keep a record.
    return this.dataSource.transaction(async (m) => {
      const saved = await m.save(rj);
      await m.query(
        `UPDATE programmes SET "rjName" = $3
          WHERE "rjName" = $2 AND id IN (SELECT "programmeId" FROM programme_rjs WHERE "rjId" = $1)`,
        [rj.id, oldName, rj.name],
      );
      await writeAudit(m, listenerId, 'rj.renamed', 'rj', rj.id, { from: oldName, to: rj.name });
      return saved;
    });
  }
  
  // Public: list active RJs
    // Public: list active, verified or legacy RJs
  findAll() {
    return this.rjRepository.find({
      where: {
        isActive: true,
        verificationStatus: In(['verified', 'legacy']),
      },
      order: { name: 'ASC' },
    });
  }

  // Public: retrieve an active RJ by slug
    // Public: retrieve an active, verified or legacy RJ by slug
  findBySlug(slug: string) {
    return this.rjRepository.findOne({
      where: {
        slug,
        isActive: true,
        verificationStatus: In(['verified', 'legacy']),
      },
    });
  }

    findById(id: string) {
    return this.rjRepository.findOne({
      where: {
        id,
        isActive: true,
        verificationStatus: In(['verified', 'legacy']),
      },
    });
  }

  // Admin: list all RJs, including inactive ones
  findAllForAdmin() {
    return this.rjRepository.find({
      order: { name: 'ASC' },
    });
  }

  // Admin: create an RJ
  async createForAdmin(data: {
    name: string;
    slug: string;
    email?: string | null;
    phone?: string | null;
    photoUrl?: string | null;
    stationId?: string | null;
  }) {
    const existing = await this.rjRepository.findOne({
      where: { slug: data.slug },
    });

    if (existing) {
      throw new ConflictException('An RJ with this slug already exists.');
    }

        const rj = this.rjRepository.create({
      ...data,
      isActive: true,
      verificationStatus: 'legacy',
    });

    return this.rjRepository.save(rj);
  }

  // Admin: update an RJ
  async updateForAdmin(
    id: string,
    data: {
      name?: string;
      slug?: string;
      email?: string | null;
      phone?: string | null;
      photoUrl?: string | null;
      stationId?: string | null;
    },
  ) {
    const rj = await this.rjRepository.findOne({ where: { id } });

    if (!rj) {
      throw new NotFoundException('RJ not found.');
    }
    if (rj.verificationStatus === 'deleted') {
      throw new BadRequestException('This RJ deleted their account; the profile cannot be changed.');
    }

    if (data.slug && data.slug !== rj.slug) {
      const existing = await this.rjRepository.findOne({
        where: { slug: data.slug },
      });

      if (existing) {
        throw new ConflictException('An RJ with this slug already exists.');
      }
    }

    Object.assign(rj, data);
    return this.rjRepository.save(rj);
  }

  // Admin: activate or deactivate an RJ
  async setActiveForAdmin(id: string, isActive: boolean) {
    const rj = await this.rjRepository.findOne({ where: { id } });

    if (!rj) {
      throw new NotFoundException('RJ not found.');
    }

    if (rj.verificationStatus === 'deleted') {
      throw new BadRequestException('This RJ deleted their account; the profile cannot be changed.');
    }
    rj.isActive = isActive;
    // Deactivating is moderation: it also hides the RJ's own programmes and
    // turns off RJ tools, and only the Super Admin can undo it.
    rj.suspendedAt = isActive ? null : (rj.suspendedAt ?? new Date());
    return this.rjRepository.save(rj);
  }
    async setVerificationForAdmin(
    id: string,
    verificationStatus: 'verified' | 'rejected',
  ) {
    const rj = await this.rjRepository.findOne({ where: { id } });

    if (!rj) {
      throw new NotFoundException('RJ not found.');
    }

    if (rj.verificationStatus === 'deleted') {
      throw new BadRequestException('This RJ deleted their account; the profile cannot be changed.');
    }
    rj.verificationStatus = verificationStatus;
    rj.isActive = verificationStatus === 'verified';

    const saved = await this.rjRepository.save(rj);

    // Record that a referred RJ is now verified (shown in the referrer's list).
    if (verificationStatus === 'verified') {
      await activateRjReferral(this.rjRepository.manager, rj.id);
    }

    // Programmes the RJ still owns are public only while the RJ is verified.
    await this.rjRepository.manager.update(
      Programme,
      { ownerRjId: rj.id },
      { isActive: rj.isActive },
    );

    return saved;
  }
}
