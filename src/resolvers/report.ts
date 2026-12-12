import { publishReportForProject } from '../report/publish-report';
import { projectKeyFrom, requireAdmin, type ResolverRequest } from './context';

export async function publishReportNow(req: ResolverRequest): Promise<{ pageUrl: string }> {
  const projectKey = projectKeyFrom(req);
  await requireAdmin(projectKey);
  return publishReportForProject(projectKey);
}
