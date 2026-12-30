export function assetLabelKey(label: string): string {
  return label.normalize('NFC').replace(/\s+/g, ' ').trim()
}
