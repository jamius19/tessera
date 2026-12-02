/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

import { Separator } from 'react-resizable-panels'

type PaneSeparatorProps = {
  /** The orientation of the parent `Group`: a horizontal group has a vertical line. */
  orientation: 'horizontal' | 'vertical'
}

/**
 * A 1 px line. The library widens the grab area around it (`resizeTargetMinimumSize`)
 * and sets `data-separator` to `hover`, `active` or `focus`.
 */
export default function PaneSeparator({ orientation }: PaneSeparatorProps): React.JSX.Element {
  const size = orientation === 'horizontal' ? 'w-px' : 'h-px'

  return (
    <Separator
      className={`${size} bg-separator outline-none data-[separator=active]:bg-separator-active data-[separator=focus]:bg-separator-active data-[separator=hover]:bg-separator-active`}
    />
  )
}
