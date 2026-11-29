type CardArtworkContent = {
  portraitPhoto?: string | null;
  cardPortraitPhoto?: string | null;
  landscapePhoto?: string | null;
  showCardDetails?: boolean;
};

export function getCardPortraitPhoto(content: CardArtworkContent): string {
  return (
    content.cardPortraitPhoto?.trim() ||
    content.portraitPhoto?.trim() ||
    content.landscapePhoto?.trim() ||
    ''
  );
}

export function shouldShowCardDetails(content: CardArtworkContent): boolean {
  return content.showCardDetails !== false;
}
