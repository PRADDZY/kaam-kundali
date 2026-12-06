import type { Category } from "@/lib/domain/catalog";
import type {
  PublicationInput,
  PublicationManifest,
  PublicProject,
} from "@/lib/domain/publication";
import type { SanitizedImage } from "./images";

export type OwnerStatus = "draft" | "published" | "withdrawn" | "deleting";
export type Owner = {
  id: string;
  slug: string;
  version: number;
  status: OwnerStatus;
};
export type PublicSnapshot = Omit<PublicationManifest, "demo"> & {
  slug: string;
  version: number;
  demo: boolean;
};
export type Example = Omit<PublicSnapshot, "projects" | "version"> & {
  project: PublicProject;
  matchedTags: string[];
};
export type PrivateVersion = {
  version: number;
  manifest: PublicationManifest;
  createdAt: string;
};

export type Store = {
  getOwner(sessionHash: string): Promise<Owner | null>;
  createOwner(
    slug: string,
    recoveryHash: string,
    sessionHash: string,
    expiresAt: string,
  ): Promise<Owner>;
  recoverOwner(
    recoveryHash: string,
    sessionHash: string,
    expiresAt: string,
  ): Promise<Owner | null>;
  ownerHistory(owner: Owner): Promise<PrivateVersion[]>;
  stageAsset(
    ownerId: string,
    image: SanitizedImage,
    assetId?: string,
  ): Promise<string>;
  publish(owner: Owner, publication: PublicationInput): Promise<Owner>;
  withdraw(owner: Owner): Promise<Owner>;
  deletePortfolio(owner: Owner): Promise<boolean>;
  readPublication(slug: string): Promise<PublicSnapshot | null>;
  readMedia(slug: string, assetId: string): Promise<Blob | null>;
  relatedExamples(category: Category, tags: string[]): Promise<Example[]>;
  checkSchema(): Promise<boolean>;
  consumeRateWindow(
    operation: string,
    ip: string,
    session: string | null,
    ipLimit: number,
    sessionLimit: number,
    globalLimit: number,
  ): Promise<boolean>;
};
