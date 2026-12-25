import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/**
 * A picture an admin uploaded for an offering, in its stored form (WebP, at
 * most 1600 px, no metadata). The `_id` is the SHA-256 of the bytes, so the
 * same picture is stored once and an address always means the same picture.
 *
 * Kept when an offering changes its picture: orders remember the address of
 * the picture they were made with.
 */
@Schema({ collection: 'offeringpictures', timestamps: true })
export class OfferingPicture {
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: Buffer, required: true })
  data: Buffer;

  @Prop({ type: Number, required: true })
  width: number;

  @Prop({ type: Number, required: true })
  height: number;
}

export type OfferingPictureDocument = HydratedDocument<OfferingPicture>;
export const OfferingPictureSchema =
  SchemaFactory.createForClass(OfferingPicture);
