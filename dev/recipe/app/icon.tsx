// ブラウザのタブやホーム画面で使うアイコン（512×512の画像）を、ビルドのときに自動で作ります。
import { ImageResponse } from "next/og";
import { IconArt } from "./iconArt";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(<IconArt size={512} />, size);
}
