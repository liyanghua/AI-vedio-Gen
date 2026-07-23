import {z} from 'zod';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const motionKitSchema = z.object({
  title: z.string().min(1).max(60),
  subtitle: z.string().min(1).max(120),
  accentColor: hexColor,
  backgroundColor: hexColor,
});

export type MotionKitProps = z.infer<typeof motionKitSchema>;

export const motionKitDefaults: MotionKitProps = {
  title: 'Make motion programmable.',
  subtitle: 'Design in React. Preview every frame. Render locally.',
  accentColor: '#ff5c45',
  backgroundColor: '#101114',
};
