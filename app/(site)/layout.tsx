import { SmoothScroll } from "@/components/providers/SmoothScroll";
import { LogoMorph } from "@/components/three/intro/LogoMorph";
import { Cursor } from "@/components/ui/Cursor";
import { Footer } from "@/components/ui/Footer";
import { Nav } from "@/components/ui/Nav";
import { VideoModal } from "@/components/ui/VideoModal";
import { ExploreOverlay } from "@/components/three/explore/ExploreOverlay";

/** Marketing site chrome. The kiosk route lives outside this group and gets none of it. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <SmoothScroll>
      <div id="top" />
      {/* First in the DOM so "Skip intro" is the first tab stop. */}
      <LogoMorph />
      <div data-site-chrome>
        <Nav />
      </div>
      {/* Above the fixed canvas (z-0); keep areas that show 3D transparent. */}
      <main data-site-chrome className="relative z-10">
        {children}
      </main>
      <div data-site-chrome>
        <Footer />
      </div>
      <ExploreOverlay />
      <VideoModal />
      <Cursor />
    </SmoothScroll>
  );
}
