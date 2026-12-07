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
  rate_low_pkr: number | null;
  rate_high_pkr: number | null;
  updated_on: string | null;
};

export type RatedMaterial = Material & {
  data_points: number | null;
  limited_data: boolean | null;
  is_stale: boolean | null;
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

export type Contractor = {
  id: string;
  username: string;
  full_name: string;
  business_name: string | null;
  photo_path: string | null;
  phone: string;
  whatsapp: string | null;
  city: string;
  areas_served: string[];
  trades: string[];
  construction_types: string[];
  styles: string[];
  years_experience: number | null;
  team_size: number | null;
  bio: string;
  instagram_url: string | null;
  facebook_url: string | null;
  tiktok_url: string | null;
  website_url: string | null;
  created_at: string;
  updated_at: string;
};

export type ContractorMaterial = {
  contractor_id: string;
  material_id: string;
  created_at: string;
};

export type PastJob = {
  id: string;
  contractor_id: string;
  slug: string;
  title: string;
  location: string | null;
  city: string | null;
  year: number | null;
  trades: string[];
  description: string;
  cover_photo_id: string | null;
  status: "draft" | "published";
  created_at: string;
  updated_at: string;
};

export type PastJobPhoto = {
  id: string;
  job_id: string;
  storage_path: string;
  position: number;
  created_at: string;
};

export type PastJobMaterial = {
  job_id: string;
  material_id: string;
  created_at: string;
};

export type ContractorQuote = {
  id: string;
  contractor_id: string;
  number: string;
  client_name: string;
  client_phone: string | null;
  site_location: string;
  project_name: string;
  valid_until: string;
  notes: string;
  terms: string;
  status: "draft" | "final";
  finalised_at: string | null;
  created_at: string;
  updated_at: string;
};

export type QuoteLine = {
  id: string;
  quote_id: string;
  description: string;
  variant_id: string | null;
  quantity: number;
  unit: string;
  rate_pkr: number;
  line_type: "material" | "labour" | "material_labour";
  position: number;
  created_at: string;
};

export type AccountRole = "admin" | "collector" | "homeowner";

export type Account = {
  id: string;
  role: AccountRole;
  created_at: string;
};

export type CatalogueStage = "grey_structure" | "finishing" | "services";

export type CatalogueUnit = "sq_ft" | "rft" | "piece" | "set" | "bag" | "tonne" | "cft";

export type CatalogueTier = "basic" | "standard" | "premium";

export type CatalogueStyle =
  | "Modern"
  | "Contemporary"
  | "Classic"
  | "Industrial"
  | "Minimal"
  | "Traditional";

export type CatalogueItem = {
  id: string;
  stage: CatalogueStage;
  name: string;
  slug: string;
  position: number;
  created_at: string;
};

export type CatalogueMaterial = {
  id: string;
  item_id: string;
  name: string;
  slug: string;
  description: string;
  created_at: string;
};

export type CatalogueVariant = {
  id: string;
  material_id: string;
  name: string;
  slug: string;
  unit: CatalogueUnit;
  tier: CatalogueTier;
  wastage_pct: number;
  good_for: string[];
  avoid_in: string[];
  upkeep: string;
  styles: CatalogueStyle[];
  is_active: boolean;
  created_at: string;
};

export type VariantPhoto = {
  id: string;
  variant_id: string;
  storage_path: string;
  credit: string | null;
  position: number;
  created_at: string;
};

export type Look = {
  id: string;
  name: string;
  slug: string;
  created_at: string;
};

export type VariantLook = {
  variant_id: string;
  look_id: string;
  created_at: string;
};

export type VariantAlternative = {
  variant_id: string;
  alternative_id: string;
  kind: "cheaper" | "premium";
  created_at: string;
};

export type RateObservationKind = "material" | "labour";

export type RateObservationSource = "field" | "schedule" | "published" | "quote" | "upload";

export type RateObservation = {
  id: string;
  variant_id: string;
  kind: RateObservationKind;
  rate_pkr: number;
  region: string;
  area: string | null;
  observed_on: string;
  source: RateObservationSource;
  source_note: string | null;
  entered_by: string | null;
  created_at: string;
};

export type PackageRate = {
  id: string;
  stage: CatalogueStage;
  tier: CatalogueTier;
  region: string;
  rate_low_pkr: number;
  rate_high_pkr: number;
  updated_on: string;
  created_at: string;
};

export type VariantRate = {
  variant_id: string;
  region: string;
  material_low: number | null;
  material_high: number | null;
  labour_low: number;
  labour_high: number;
  installed_low: number | null;
  installed_high: number | null;
  data_points: number;
  latest_on: string | null;
  limited_data: boolean;
  is_stale: boolean;
};

export type Homeowner = {
  id: string;
  full_name: string;
  city: string;
  referred_by_code: string | null;
  created_at: string;
};

export type HomePlan = {
  id: string;
  owner_id: string;
  title: string;
  covered_area_sqft: number | null;
  budget_pkr: number | null;
  share_id: string;
  created_at: string;
  updated_at: string;
  revision: number;
};

export type HomePlanRoom = {
  id: string;
  plan_id: string;
  name: string;
  position: number;
  created_at: string;
};

export type HomePlanLine = {
  id: string;
  room_id: string;
  item_id: string;
  variant_id: string;
  quantity: number;
  position: number;
  created_at: string;
};

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Table<Row, Relationships = []> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: Relationships;
};

type View<Row> = {
  Row: Row;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      accounts: Table<Account>;
      homeowners: Table<Homeowner>;
      plans: Table<HomePlan>;
      plan_rooms: Table<HomePlanRoom>;
      plan_lines: Table<HomePlanLine>;
      architects: Table<Architect>;
      projects: Table<Project>;
      project_photos: Table<ProjectPhoto>;
      option_sheets: Table<OptionSheet>;
      sheet_rooms: Table<SheetRoom>;
      sheet_items: Table<SheetItem>;
      sheet_options: Table<SheetOption>;
      contractors: Table<Contractor>;
      contractor_materials: Table<ContractorMaterial>;
      past_jobs: Table<PastJob>;
      past_job_photos: Table<PastJobPhoto>;
      past_job_materials: Table<PastJobMaterial>;
      quotes: Table<ContractorQuote>;
      quote_lines: Table<QuoteLine>;
      catalogue_items: Table<CatalogueItem>;
      catalogue_materials: Table<CatalogueMaterial, [{
        foreignKeyName: "catalogue_materials_item_id_fkey";
        columns: ["item_id"];
        isOneToOne: false;
        referencedRelation: "catalogue_items";
        referencedColumns: ["id"];
      }]>;
      catalogue_variants: Table<CatalogueVariant, [{
        foreignKeyName: "catalogue_variants_material_id_fkey";
        columns: ["material_id"];
        isOneToOne: false;
        referencedRelation: "catalogue_materials";
        referencedColumns: ["id"];
      }]>;
      variant_photos: Table<VariantPhoto>;
      looks: Table<Look>;
      variant_looks: Table<VariantLook>;
      variant_alternatives: Table<VariantAlternative>;
      rate_observations: Table<RateObservation, [{
        foreignKeyName: "rate_observations_variant_id_fkey";
        columns: ["variant_id"];
        isOneToOne: false;
        referencedRelation: "catalogue_variants";
        referencedColumns: ["id"];
      }]>;
      package_rates: Table<PackageRate>;
    };
    Views: {
      materials: View<Material>;
      variant_rates: View<VariantRate>;
      contractor_public_materials: View<Pick<Material, "id" | "name">>;
    };
    Functions: {
      initialize_homeowner: { Args: { referral_code?: string | null }; Returns: undefined };
      save_home_plan: { Args: { plan_data: Json }; Returns: Json };
      save_home_plan_checked: { Args: { plan_data: Json; expected_revision?: number | null }; Returns: Json };
      save_option_sheet: { Args: { sheet_data: Json }; Returns: string };
      save_contractor_quote: { Args: { quote_data: Json }; Returns: string };
      get_shared_plan: { Args: { share_id: string }; Returns: Json };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
