// iPhone の「ホーム画面に追加」で使われるアイコン（180×180）です。
import { ImageResponse } from "next/og";
import { IconArt } from "./iconArt";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(<IconArt size={180} />, size);
}
