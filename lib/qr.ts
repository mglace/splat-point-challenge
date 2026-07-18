import 'server-only';
import QRCode from 'qrcode';
import { joinUrl } from '@/lib/env';

/** PNG bytes for a competition's join QR code (Flow A/Flow 8: Welcome Kit). */
export async function generateJoinQrPng(slug: string): Promise<Uint8Array> {
  const buffer = await QRCode.toBuffer(joinUrl(slug), {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 512,
  });
  return new Uint8Array(buffer);
}
