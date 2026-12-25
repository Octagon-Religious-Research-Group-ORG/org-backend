import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Model } from 'mongoose';
import { preparePicture } from '../members/picture-processing';
import {
  OfferingPicture,
  OfferingPictureDocument,
} from './schemas/offering-picture.schema';

/** Largest upload accepted; what is stored is far smaller. */
export const MAX_OFFERING_PICTURE_BYTES = 5 * 1024 * 1024;

/** What every stored picture is, whatever was uploaded. */
export const OFFERING_PICTURE_TYPE = 'image/webp';

/** The start of a stored picture's address, under the API's own address. */
export const OFFERING_PICTURE_PATH = '/offering-pictures/';

const PICTURE_ID = /^[a-f0-9]{64}$/;

/**
 * Pictures of offerings, kept in the site's own database. No outside storage
 * service, and no address of somebody else's site.
 */
@Injectable()
export class OfferingPicturesService {
  constructor(
    @InjectModel(OfferingPicture.name)
    private readonly pictureModel: Model<OfferingPictureDocument>,
  ) {}

  /**
   * Checks what the bytes really are and re-encodes them, as member pictures
   * are, then stores the result.
   *
   * @returns the address to put on an offering
   * @throws BadRequestException when there is no file, or it is not a picture
   */
  async store(upload: Buffer | undefined) {
    if (!upload?.length) {
      throw new BadRequestException('Choose a picture to upload.');
    }
    const { data, width, height } = await preparePicture(upload);
    const _id = createHash('sha256').update(data).digest('hex');
    await this.pictureModel
      .updateOne(
        { _id },
        { $setOnInsert: { data, width, height } },
        { upsert: true },
      )
      .exec();
    return { imageUrl: `${OFFERING_PICTURE_PATH}${_id}`, width, height };
  }

  /** @throws NotFoundException when no such picture is stored */
  async read(id: string): Promise<Buffer> {
    // Not `lean`: Mongoose then turns the driver's Binary into a Buffer.
    const picture = PICTURE_ID.test(id)
      ? await this.pictureModel.findById(id).exec()
      : null;
    if (!picture) throw new NotFoundException('That picture does not exist.');
    return picture.data;
  }

  /** Whether this address is one that {@link store} gave out. */
  async isStored(imageUrl: string): Promise<boolean> {
    const id = imageUrl.slice(OFFERING_PICTURE_PATH.length);
    return (await this.pictureModel.exists({ _id: id }).exec()) !== null;
  }
}
