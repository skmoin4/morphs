import { CHAPTER_ORDER } from "@/lib/journey";
import { Hero } from "@/components/sections/Hero";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { Why } from "@/components/sections/Why";
import { Exhibition } from "@/components/sections/Exhibition";
import { Contact } from "@/components/sections/Contact";
import { PluginsStory } from "@/components/sections/PluginsStory";
import { ScrollStory } from "@/components/sections/ScrollStory";
import { PluginChapter } from "@/components/sections/PluginChapter";
import { ToolLibrary } from "@/components/sections/ToolLibrary";

export default function Home() {
  return (
    <>
      <Hero />

      {/* Transparent: the fixed stage behind carries the story and the four chapters. */}
      <PluginsStory>
        <ScrollStory />
        {CHAPTER_ORDER.map((id, i) => (
          <PluginChapter key={id} id={id} index={i} />
        ))}
      </PluginsStory>

      <ToolLibrary />

      <HowItWorks />
      <Why />
      <Exhibition />
      <Contact />
    </>
  );
}
