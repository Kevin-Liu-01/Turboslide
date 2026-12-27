import type { ReactNode } from 'react';

import { AppBarBrand } from '@turboslide/chrome/AppBarBrand';
import type { LinkComponent } from '@turboslide/chrome/editor-shell';

import './page-frame.css';

/**
 * The frame of the plain pages outside the editor, the refused page and You need access: the room
 * at full strength with the lockup in its corner and one column of content. The caller names the
 * root's classes and its element: a `main` for a page that owns the document, a `div` around a
 * component that draws its own `main` (YouNeedAccess.tsx).
 */
export function PageFrame({
  as = 'main',
  className,
  control,
  linkComponent,
  children,
}: {
  as?: 'main' | 'div';
  className?: string;
  control?: string;
  linkComponent?: LinkComponent;
  children: ReactNode;
}) {
  const Root = as;
  return (
    <Root
      className={className === undefined ? 'ts-page-frame' : `ts-page-frame ${className}`}
      data-control={control}
    >
      <header className="ts-page-frame-bar">
        <AppBarBrand
          {...(linkComponent === undefined ? {} : { linkComponent })}
          homeTo="/decks"
          aboutTo="/home"
        />
      </header>
      <div className="ts-page-frame-body">{children}</div>
    </Root>
  );
}
