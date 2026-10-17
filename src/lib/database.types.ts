export type Architect = {
  id: string;
  username: string;
  full_name: string;
  firm_name: string | null;
  photo_path: string | null;
  city: string;
  bio: string;
  registration_no: string | null;
  building_types: string[];
  typical_size: string | null;
  styles: string[];
  software: string[];
  phone: string | null;
  contact_email: string;
  instagram_url: string | null;
  behance_url: string | null;
  linkedin_url: string | null;
  website_url: string | null;
  created_at: string;
  updated_at: string;
};

export type Project = {
  id: string;
  architect_id: string;
  slug: string;
  title: string;
  building_type: string;
  city: string | null;
  year_completed: number | null;
  covered_area_sqft: number | null;
  styles: string[];
  description: string;
  materials: string[];
  cover_photo_id: string | null;
  status: "draft" | "published";
  created_at: string;
  updated_at: string;
};

export type ProjectPhoto = {
  id: string;
  project_id: string;
  storage_path: string;
  position: number;
  created_at: string;
};

export type Material = {
  id: string;
  name: string;
  category: string;
  unit: string;
  rate_low_pkr: number;
  rate_high_pkr: number;
  updated_on: string;
  created_at: string;
};

export type OptionSheet = {
  id: string;
  architect_id: string;
  client_name: string;
  project_name: string;
  created_at: string;
  updated_at: string;
};

export type SheetRoom = {
  id: string;
  sheet_id: string;
  name: string;
  position: number;
  created_at: string;
};

export type SheetItem = {
  id: string;
  room_id: string;
  item_name: string;
  quantity: number;
  unit: string;
  position: number;
  created_at: string;
};

export type SheetOption = {
  id: string;
  item_id: string;
  material_id: string;
  is_recommended: boolean;
  created_at: string;
};

type Table<Row> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      architects: Table<Architect>;
      projects: Table<Project>;
      project_photos: Table<ProjectPhoto>;
      materials: Table<Material>;
      option_sheets: Table<OptionSheet>;
      sheet_rooms: Table<SheetRoom>;
      sheet_items: Table<SheetItem>;
      sheet_options: Table<SheetOption>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
