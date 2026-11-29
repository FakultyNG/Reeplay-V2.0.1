const IOS_STATIC_ICON_MIN_MS = 2200;
const IOS_STATIC_ICON_MAX_MS = 2800;

let iconVisibleAt: number | null = null;

export function markIOSLaunchIconVisible(): void {
  if (iconVisibleAt === null) iconVisibleAt = Date.now();
}

export function getIOSLaunchIconVisibleAt(): number {
  return iconVisibleAt ?? Date.now();
}

export {IOS_STATIC_ICON_MIN_MS, IOS_STATIC_ICON_MAX_MS};
