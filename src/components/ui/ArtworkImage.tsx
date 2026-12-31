import type { ReactNode } from 'react';
import { Image } from 'lucide-react';

/**
 * 图文卡片（作品详情、版本详情）的外层：窄屏上下排，560px 起左右并排。
 * 560px 是为了 Duo 展开竖放（669）和横放的手机。骨架屏也用它，加载前后不跳。
 */
export function ImageCard({ children }: { children: ReactNode }) {
  return <div className="flex flex-col min-[560px]:flex-row gap-6">{children}</div>;
}

const FRAME =
  'w-full min-[560px]:w-[min(16rem,40vw)] shrink-0 self-start bg-muted rounded-lg overflow-hidden';
// 作品图不裁切：高度按图自己的比例，再封顶，横屏竖屏都是一打开就看得到整张。
// 加载完之前按 3:2 占位
const PICTURE =
  'block w-full h-auto aspect-[auto_3/2] object-contain max-h-[min(20rem,var(--spacing-picture-room))] min-[560px]:max-h-[min(24rem,var(--spacing-picture-room))] lg:max-h-[min(24rem,60dvh)]';

interface ArtworkImageProps {
  src: string | null | undefined;
  alt: string | undefined;
}

export function ArtworkImage({ src, alt }: ArtworkImageProps) {
  return (
    <div className={FRAME}>
      {src ? (
        <img src={src} alt={alt} className={PICTURE} />
      ) : (
        <div className="aspect-[3/2] flex items-center justify-center text-muted-foreground">
          <Image className="w-12 h-12" />
        </div>
      )}
    </div>
  );
}

/** 图文卡片加载中的样子 */
export function ImageCardSkeleton() {
  return (
    <ImageCard>
      <div className={`${FRAME} aspect-[3/2] animate-pulse`} />
      <div className="flex-1 space-y-4">
        <div className="h-8 bg-muted rounded w-3/4 animate-pulse" />
        <div className="h-4 bg-muted rounded w-1/2 animate-pulse" />
        <div className="h-4 bg-muted rounded w-2/3 animate-pulse" />
        <div className="h-4 bg-muted rounded w-1/3 animate-pulse" />
      </div>
    </ImageCard>
  );
}
