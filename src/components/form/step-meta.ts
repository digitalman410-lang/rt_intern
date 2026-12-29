import type { FormStep } from "@/lib/schemas";

/** Bilingual titles and short descriptions for each form step. */
export const STEP_META: Record<
  FormStep,
  { titleRw: string; titleEn: string; descRw: string; descEn: string }
> = {
  1: {
    titleRw: "Umwanyeshuri",
    titleEn: "Student",
    descRw: "Amakuru yawe bwite n'aho twakugeraho.",
    descEn: "Your personal details and contact information.",
  },
  2: {
    titleRw: "Amashuri",
    titleEn: "Academic",
    descRw: "Amakuru y'ishuri uryiga n'umurezi ukuyobora.",
    descEn: "Details about your school, studies and supervisor.",
  },
  3: {
    titleRw: "Ishami rya RTGroup",
    titleEn: "RTGroup department",
    descRw: "Hitamo ishami wifuza cyane n'irindi ushobora guhitirwamo.",
    descEn: "Choose your preferred department and an optional second choice.",
  },
  4: {
    titleRw: "Ubumenyi n'imyitozo",
    titleEn: "Practical skills",
    descRw: "Tubwire ubumenyi ufite, ibyo wakoze n'ibyo ushaka kwiga.",
    descEn: "Tell us what you know, what you have built and what you want to learn.",
  },
  5: {
    titleRw: "Indahiro no kugenzura",
    titleEn: "Declaration & review",
    descRw: "Genzura amakuru yawe, wandike umukono, uhitemo uko wishyura.",
    descEn: "Review your details, sign, and choose how you will pay.",
  },
};
