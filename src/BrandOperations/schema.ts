import {z} from 'zod';
import {BRAND_OPERATIONS_CTA} from './content';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
// At the 36px minimum tier, 40 Chinese characters fit the two-line title box.
export const BRAND_OPERATIONS_TITLE_MAX_LENGTH = 40;

export const brandOperationsSchema = z.object({
  title: z.string().min(1).max(BRAND_OPERATIONS_TITLE_MAX_LENGTH),
  cta: z.string().min(1).max(60),
  primaryColor: hexColor,
  accentColor: hexColor,
  riskColor: hexColor,
  narrationEnabled: z.boolean(),
  musicEnabled: z.boolean(),
  narrationVolume: z.number().min(0).max(1),
  musicVolume: z.number().min(0).max(1),
});

export type BrandOperationsProps = z.infer<typeof brandOperationsSchema>;

export const brandOperationsDefaults: BrandOperationsProps = {
  title: '为什么品牌需要的不是代运营，而是一套经营系统',
  cta: BRAND_OPERATIONS_CTA,
  primaryColor: '#0B1F3A',
  accentColor: '#2F80ED',
  riskColor: '#F2994A',
  narrationEnabled: true,
  musicEnabled: false,
  narrationVolume: 1,
  musicVolume: 1,
};
