import { StartScreen } from "@/components/start/StartScreen";
import { getBrandLogo } from "@/lib/brand";

export default function StartPage() {
  return <StartScreen logoSrc={getBrandLogo()?.src ?? null} />;
}
