import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/**
 * One tab of the offerings page. The `_id` is the address part that offerings
 * store as their `category`; it never changes, so renaming a category moves
 * nothing.
 */
@Schema({ collection: 'offeringcategories', timestamps: true })
export class OfferingCategory {
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: String, required: true })
  name: string;

  /** Place among the tabs, lowest first. */
  @Prop({ type: Number, required: true })
  position: number;
}

export type OfferingCategoryDocument = HydratedDocument<OfferingCategory>;
export const OfferingCategorySchema =
  SchemaFactory.createForClass(OfferingCategory);
