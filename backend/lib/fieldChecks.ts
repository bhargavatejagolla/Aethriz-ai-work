/** Length and format limits for details people save about themselves. */
const UPLOADED_IMAGE = /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/]+={0,2}$/i;
export const MAX_UPLOADED_IMAGE_CHARS = 4_000_000; // about 3 MB of picture
export const MAX_VISIT_NOTE_CHARS = 5_000;
const MAX_OTHER_CHARS = 200_000;

export function isUploadedImage(value: string): boolean {
  return value.length <= MAX_UPLOADED_IMAGE_CHARS && UPLOADED_IMAGE.test(value);
}

/** For public forms: every field sent must be text, and no longer than its limit. */
export function textFieldsError(body: Record<string, unknown>, limits: Record<string, number>): string | null {
  for (const [key, max] of Object.entries(limits)) {
    const value = body[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string") return `The ${key} field must be text.`;
    if (value.trim().length > max) return `The ${key} field can be at most ${max} characters.`;
  }
  return null;
}

/** The request body as an object, or null when it is not one. */
export async function readForm(req: { json: () => Promise<unknown> }): Promise<Record<string, unknown> | null> {
  const body = await req.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

const TEXT_LIMITS: Record<string, [string, number]> = {
  name: ["Name", 100],
  gender: ["Gender", 40],
  dob: ["Date of birth", 40],
  address: ["Address", 500],
  medicalHistory: ["Medical history", 5_000],
  allergies: ["Allergies", 2_000],
  specialization: ["Specialisation", 100],
  qualification: ["Qualification", 200],
  registrationNo: ["Registration number", 60],
  hospital: ["Hospital", 200],
  location: ["Location", 200],
  bio: ["About you", 2_000],
};

/** Returns why these details cannot be saved, or null when they can. */
export function detailsError(body: Record<string, unknown>): string | null {
  for (const [key, [label, max]] of Object.entries(TEXT_LIMITS)) {
    const value = body[key];
    if (typeof value === "string" && value.trim().length > max) return `${label} can be at most ${max} characters.`;
  }
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (phone && (!/^\+?[\d\s().-]{7,25}$/.test(phone) || phone.replace(/\D/g, "").length > 15)) {
    return "Please enter a valid mobile number.";
  }
  const photo = typeof body.profileImage === "string" ? body.profileImage.trim() : "";
  if (photo && !isUploadedImage(photo) && !(photo.length <= 2048 && /^https?:\/\//i.test(photo))) {
    return "Please upload a PNG, JPG, WEBP or GIF photo.";
  }
  const rest = JSON.stringify({ ...body, profileImage: undefined });
  return rest.length > MAX_OTHER_CHARS ? "Too much information was sent to save." : null;
}
