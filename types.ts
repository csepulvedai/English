
export enum ScenarioType {
  ACADEMIC_PRESENTATION = 'Academic Presentation',
  OFFICE_HOURS = 'Office Hours',
  RESEARCH_DISCUSSION = 'Research Discussion',
  CAMPUS_LIFE = 'Campus Social Life',
  JOB_INTERVIEW = 'Internship Interview'
}

export interface Scenario {
  id: string;
  type: ScenarioType;
  title: string;
  description: string;
  systemInstruction: string;
  icon: string;
}

export interface TranscriptionItem {
  role: 'user' | 'model';
  text: string;
  timestamp: number;
}
