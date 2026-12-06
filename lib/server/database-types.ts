import type { OwnerStatus } from "./types";

type Table<
  Row,
  Insert = Partial<Row>,
  Update = Partial<Row>,
  Relationships = [],
> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: Relationships;
};

type Rpc<Args, Returns> = { Args: Args; Returns: Returns };

export type PortfolioRow = {
  id: string;
  slug: string;
  recovery_hash: string;
  current_version: number;
  state_revision: number;
  status: OwnerStatus;
  demo: boolean;
};

type SessionRow = {
  session_hash: string;
  portfolio_id: string;
  expires_at: string;
};
type AssetRow = {
  id: string;
  portfolio_id: string;
  digest: string;
  storage_key: string;
  width: number;
  height: number;
  ready: boolean;
  purging: boolean;
  reserved_at: string;
};
type PublicationRow = {
  portfolio_id: string;
  version: number;
  idempotency_key: string;
  expected_version: number;
  expected_state_revision: number | null;
  manifest: unknown;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      kk_portfolios: Table<
        PortfolioRow,
        Pick<PortfolioRow, "slug" | "recovery_hash"> &
          Partial<Pick<PortfolioRow, "demo">>,
        never
      >;
      kk_sessions: Table<
        SessionRow,
        SessionRow,
        Partial<SessionRow>,
        [
          {
            foreignKeyName: "kk_sessions_portfolio_id_fkey";
            columns: ["portfolio_id"];
            referencedRelation: "kk_portfolios";
            referencedColumns: ["id"];
          },
        ]
      >;
      kk_assets: Table<AssetRow, Partial<AssetRow>, never>;
      kk_publications: Table<
        PublicationRow,
        Partial<PublicationRow>,
        Partial<PublicationRow>,
        [
          {
            foreignKeyName: "kk_publications_portfolio_id_fkey";
            columns: ["portfolio_id"];
            referencedRelation: "kk_portfolios";
            referencedColumns: ["id"];
          },
        ]
      >;
      kk_schema_version: Table<{ version: number }>;
    };
    Views: Record<never, never>;
    Functions: {
      kk_create_owner: Rpc<
        {
          p_slug: string;
          p_recovery: string;
          p_session: string;
          p_expires: string;
        },
        PortfolioRow[]
      >;
      kk_reserve_asset_v2: Rpc<
        {
          p_portfolio: string;
          p_digest: string;
          p_width: number;
          p_height: number;
          p_id: string;
        },
        AssetRow[]
      >;
      kk_mark_stale_assets_v2: Rpc<
        { p_portfolio: string },
        Pick<AssetRow, "id" | "storage_key">[]
      >;
      kk_finish_asset_v2: Rpc<{ p_portfolio: string; p_asset: string }, string>;
      kk_publish_v2: Rpc<
        {
          p_portfolio: string;
          p_expected: number;
          p_expected_state_revision: number;
          p_key: string;
          p_manifest: unknown;
        },
        PortfolioRow[]
      >;
      kk_withdraw_v2: Rpc<
        { p_portfolio: string; p_expected_state_revision: number },
        PortfolioRow[]
      >;
      kk_begin_delete_v2: Rpc<
        { p_portfolio: string; p_expected_state_revision: number },
        PortfolioRow[]
      >;
      kk_finish_delete_v2: Rpc<{ p_portfolio: string }, boolean>;
      kk_owner_publication_v2: Rpc<
        { p_portfolio: string },
        {
          version: number;
          state_revision: number;
          status: OwnerStatus;
          manifest: unknown;
        }[]
      >;
      kk_owner_media_v2: Rpc<
        {
          p_portfolio: string;
          p_asset: string;
          p_version: number;
          p_state_revision: number;
        },
        {
          version: number;
          state_revision: number;
          status: OwnerStatus;
          storage_key: string | null;
        }[]
      >;
      kk_publication: Rpc<
        { p_slug: string },
        { slug: string; version: number; demo: boolean; manifest: unknown }[]
      >;
      kk_media: Rpc<{ p_slug: string; p_asset: string }, string | null>;
      kk_examples: Rpc<
        { p_category: string; p_tags: string[] },
        {
          slug: string;
          demo: boolean;
          profile: unknown;
          project: unknown;
          matched_tags: string[];
        }[]
      >;
      kk_rate_limit: Rpc<
        {
          p_operation: string;
          p_ip: string;
          p_session: string | null;
          p_ip_limit: number;
          p_session_limit: number;
          p_global_limit: number;
        },
        boolean
      >;
    };
  };
};
