import { useState } from 'react';
import { useLocation } from 'wouter';
import { useArchivedView, useProject, useRestore } from '../../api/hooks';
import { paths } from '../../app/routes';
import { DeleteProject } from '../../sheets/DeleteProject';
import { RemoveDemo } from '../../sheets/RemoveDemo';
import { Chip, Icon, Menu, type MenuItem } from '../../ui';
import { ArchiveProjectSheet } from './ArchiveProjectSheet';

export function TitleMenu({ slug }: { slug: string }) {
  const [, navigate] = useLocation();
  const project = useProject(slug).data?.project;
  const archived = useArchivedView();
  const restore = useRestore();
  const [sheet, setSheet] = useState<'archive' | 'delete' | 'demo' | null>(null);

  const gh = project?.github ?? null;
  const repoHref = gh ? (/^https?:\/\//.test(gh) ? gh : `https://github.com/${gh}`) : project?.repo && /^https?:\/\//.test(project.repo) ? project.repo : null;
  const items: MenuItem[] = [{ label: 'Settings', onSelect: () => navigate(paths.projectSettings(slug) + (archived ? '?archived=1' : '')) }];
  if (repoHref) items.push({ label: 'Open repository', href: repoHref });
  if (project?.vaultNote) items.push({ label: 'Open vault note', href: `obsidian://open?path=${encodeURIComponent(project.vaultNote)}` });
  if (archived) items.push({ label: 'Unarchive', onSelect: () => project && restore.mutate({ entity: 'project', id: project.id }, { onSuccess: () => navigate(paths.project(slug)) }) });
  else if (!project?.demo) items.push({ label: 'Archive', danger: true, onSelect: () => setSheet('archive') });
  if (project?.demo) items.push({ label: 'Remove demo project', danger: true, onSelect: () => setSheet('demo') });
  else items.push({ label: 'Delete…', danger: true, onSelect: () => setSheet('delete') });

  const name = project?.name ?? slug;
  return (
    <>
      <Menu
        align="start"
        label={name}
        triggerClassName="pj-title"
        trigger={
          <>
            <span className="pj-title__text" dir="auto" title={name}>
              {name}
            </span>
            <span className="pj-title__chev">
              <Icon name="chevronDown" size={12} />
            </span>
          </>
        }
        items={items}
      />
      {project?.demo && (
        <span className="pj-demo">
          <Chip tone="accent">Demo</Chip>
        </span>
      )}
      {sheet === 'archive' && project && <ArchiveProjectSheet project={project} onClose={() => setSheet(null)} />}
      {sheet === 'delete' && project && <DeleteProject project={project} onClose={() => setSheet(null)} />}
      {sheet === 'demo' && <RemoveDemo slug={slug} onClose={() => setSheet(null)} />}
    </>
  );
}
