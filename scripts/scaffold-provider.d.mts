export interface ScaffoldInput {
  slug: string;
  displayName?: string;
  origin?: string;
  topupPath?: string;
  networks?: string[];
}

export interface ScaffoldFile {
  path: string;
  content: string;
}

export declare function buildProviderFiles(input: ScaffoldInput): ScaffoldFile[];
