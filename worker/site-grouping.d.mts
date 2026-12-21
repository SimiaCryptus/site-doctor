export function isGithubPagesHost(hostname: string | null | undefined): boolean;
export function githubPagesOwner(hostname: string | null | undefined): string | null;
export function canonicalGithubPagesSiteKey(hostname: string): string;
export function mergeFindingGroups(groupsList: Array<Array<Record<string, any>> | undefined>, limit?: number): Array<Record<string, any>>;
export function mergeSitedrSummaries(summaries: Array<Record<string, any> | null | undefined>): Record<string, any> | null;
export function collapseGithubPagesSites(report: Record<string, any>): Record<string, any>;
