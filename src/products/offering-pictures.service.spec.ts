import mongoose from 'mongoose';
import sharp from 'sharp';
import { fakeModel } from '../test-support/fake-model.mocks-spec';
import {
  OFFERING_PICTURE_PATH,
  OfferingPicturesService,
} from './offering-pictures.service';
import { OfferingPictureSchema } from './schemas/offering-picture.schema';

const png = () =>
  sharp({
    create: { width: 40, height: 20, channels: 3, background: '#9dcf83' },
  })
    .png()
    .toBuffer();

describe('OfferingPicturesService', () => {
  it('stores a picture as WebP, once however often it is sent', async () => {
    const model = fakeModel();
    const service = new OfferingPicturesService(model as never);

    const first = await service.store(await png());
    const second = await service.store(await png());

    expect(second).toEqual(first);
    expect(first).toMatchObject({ width: 40, height: 20 });
    expect(model.docs).toHaveLength(1);
    const { format } = await sharp(model.docs[0].data as Buffer).metadata();
    expect(format).toBe('webp');
    await expect(service.isStored(first.imageUrl)).resolves.toBe(true);
    await expect(
      service.isStored(`${OFFERING_PICTURE_PATH}${'0'.repeat(64)}`),
    ).resolves.toBe(false);
  });

  it.each([
    ['nothing', undefined],
    ['an empty file', Buffer.alloc(0)],
    ['text named like a picture', Buffer.from('not a picture')],
    [
      'an SVG, which can hold a script',
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>',
      ),
    ],
  ])('refuses %s', async (_name, upload) => {
    const model = fakeModel();
    await expect(
      new OfferingPicturesService(model as never).store(upload),
    ).rejects.toMatchObject({ status: 400 });
    expect(model.docs).toHaveLength(0);
  });

  it('reads one back as bytes, and nothing for a made-up address', async () => {
    const id = 'a'.repeat(64);
    const Picture = new mongoose.Mongoose().model('P', OfferingPictureSchema);
    // As the driver returns it: bytes come back as a BSON Binary.
    const document = Picture.hydrate({
      _id: id,
      data: new mongoose.mongo.Binary(Buffer.from('bytes')),
    });
    const findById = jest.fn((wanted: string) => ({
      exec: () => Promise.resolve(wanted === id ? document : null),
    }));
    const service = new OfferingPicturesService({ findById } as never);

    const data = await service.read(id);
    expect(Buffer.isBuffer(data)).toBe(true);
    expect(data.toString()).toBe('bytes');
    await expect(service.read('b'.repeat(64))).rejects.toMatchObject({
      status: 404,
    });
    await expect(service.read('../secrets')).rejects.toMatchObject({
      status: 404,
    });
    expect(findById).toHaveBeenCalledTimes(2);
  });
});
