import type {
  DepartmentId,
  Gender,
  Level,
  PaymentChoice,
  YesNo,
} from "./constants";

/**
 * Lightweight form shape + empty defaults (no Zod / no runtime dependencies)
 * so the start screen can inspect saved drafts without pulling the validation
 * library into its client bundle.
 */

export interface FormValues {
  // Step 1 — Student
  fullName: string;
  dateOfBirth: string;
  gender: Gender;
  phone: string;
  parentGuardianName: string;
  parentGuardianPhone: string;
  whatsappSameAsPhone: boolean;
  whatsapp: string;
  email: string;
  residence: string;
  // Step 2 — Academic
  schoolName: string;
  level: Level;
  option: string;
  academicYear: string;
  supervisorName: string;
  supervisorPhone: string;
  // Step 3 — RTGroup department
  preferredDepartment: DepartmentId;
  secondDepartment: DepartmentId | "";
  // Step 4 — Practical skills
  hasProjects: YesNo;
  projectsDescription: string;
  currentSkills: string;
  hasInternship: YesNo;
  desiredSkills: string;
  motivation: string;
  readyForPractical: YesNo;
  // Step 5 — Declaration & review
  declarationAccepted: boolean;
  signature: string;
  smsConsent: boolean;
  paymentChoice: PaymentChoice;
}

/** Initial/empty values. Empty selects are cast so one state shape fits RHF. */
export const emptyFormValues: FormValues = {
  fullName: "",
  dateOfBirth: "",
  gender: "" as Gender,
  phone: "",
  parentGuardianName: "",
  parentGuardianPhone: "",
  whatsappSameAsPhone: false,
  whatsapp: "",
  email: "",
  residence: "",
  schoolName: "",
  level: "" as Level,
  option: "",
  academicYear: "",
  supervisorName: "",
  supervisorPhone: "",
  preferredDepartment: "" as DepartmentId,
  secondDepartment: "",
  hasProjects: "" as YesNo,
  projectsDescription: "",
  currentSkills: "",
  hasInternship: "" as YesNo,
  desiredSkills: "",
  motivation: "",
  readyForPractical: "" as YesNo,
  declarationAccepted: false,
  signature: "",
  smsConsent: false,
  paymentChoice: "PAY_NOW",
};

export const FORM_FIELD_KEYS = Object.keys(emptyFormValues) as Array<keyof FormValues>;

/** True when at least one field differs from its empty value. */
export function formHasAnyData(values: Partial<FormValues>): boolean {
  return FORM_FIELD_KEYS.some((key) => {
    const value = values[key];
    if (value === undefined) return false;
    return value !== emptyFormValues[key];
  });
}
