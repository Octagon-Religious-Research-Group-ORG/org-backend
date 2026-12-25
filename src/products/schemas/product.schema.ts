import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/** The `_id` of an offering category; an admin can add and rename them. */
export type ProductCategory = string;

export const AVAILABILITIES = ['active', 'made-to-order', 'paused'] as const;
/** `paused` is off the public page: a draft, or not offered for now. */
export type ProductAvailability = (typeof AVAILABILITIES)[number];

@Schema({ _id: false })
export class ProductVariant {
  @Prop({ type: String, required: true })
  id: string;

  @Prop({ type: String, required: true })
  label: string;

  @Prop({ type: Number })
  suggestedDonationCents?: number;

  @Prop({ type: Object, default: {} })
  options: Record<string, string>;
}

export const ProductVariantSchema =
  SchemaFactory.createForClass(ProductVariant);

@Schema({ timestamps: true })
export class Product {
  @Prop({ type: String, required: true, unique: true, index: true })
  slug: string;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, required: true })
  category: ProductCategory;

  @Prop({ type: String, required: true })
  summary: string;

  @Prop({ type: String, required: true })
  description: string;

  @Prop({ type: [String], default: [] })
  specifications: string[];

  @Prop({ type: String, required: true })
  imageUrl: string;

  @Prop({ type: String, required: true })
  imageAlt: string;

  @Prop({ type: String, default: 'active' })
  availability: ProductAvailability;

  @Prop({ type: [ProductVariantSchema], required: true })
  variants: ProductVariant[];

  /** Place on the page, lowest first; an admin sets it. */
  @Prop({ type: Number })
  position?: number;

  /** Counts admin edits, so two admins cannot overwrite each other unseen. */
  @Prop({ type: Number })
  revision?: number;

  createdAt?: Date;
  updatedAt?: Date;
}

export type ProductDocument = HydratedDocument<Product>;
export const ProductSchema = SchemaFactory.createForClass(Product);
