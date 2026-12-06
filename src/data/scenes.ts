// Preview scenes and subjects. Distances and sizes in millimetres.

export type SceneId = "park" | "city" | "studio";

export const SCENES: { id: SceneId; label: string; ev: number; kelvin: number; hint: string }[] = [
  { id: "park", label: "Park, golden hour", ev: 12, kelvin: 3800, hint: "Trees and string lights behind the subject" },
  { id: "city", label: "City at night", ev: 5, kelvin: 3400, hint: "Street lights and windows: big bokeh balls" },
  { id: "studio", label: "Studio backdrop", ev: 9, kelvin: 5500, hint: "Paper backdrop with fairy lights" },
];

export type SubjectId = "person" | "dog" | "flower";

export const SUBJECTS: {
  id: SubjectId;
  label: string;
  height: number; // mm
  camHeight: number; // mm, where the camera is held
  defaultDistance: number; // mm
}[] = [
  { id: "person", label: "Person", height: 1750, camHeight: 1500, defaultDistance: 3000 },
  { id: "dog", label: "Dog", height: 620, camHeight: 450, defaultDistance: 1800 },
  { id: "flower", label: "Flower (macro)", height: 160, camHeight: 120, defaultDistance: 350 },
];

export const sceneById = (id: SceneId) => SCENES.find((s) => s.id === id) ?? SCENES[0];
export const subjectById = (id: SubjectId) => SUBJECTS.find((s) => s.id === id) ?? SUBJECTS[0];
