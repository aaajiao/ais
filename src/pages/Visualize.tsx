import { lazy, Suspense, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Loader2, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { BELOW_APP_BAR } from '@/hooks/useMainScrollRestoration';
import { useVisualizationData } from '@/hooks/queries/useVisualizationData';
import { useVisualizationSelection } from '@/hooks/useVisualizationSelection';
import StrataView from '@/components/visualize/StrataView';

const MarketsView = lazy(() => import('@/components/visualize/MarketsView'));
const TerminalView = lazy(() => import('@/components/visualize/TerminalView'));
const DiasporaView = lazy(() => import('@/components/visualize/DiasporaView'));

type ViewKey = 'strata' | 'markets' | 'terminal' | 'diaspora';
const VALID_VIEWS: ViewKey[] = ['strata', 'markets', 'terminal', 'diaspora'];

function isValidView(v: string | null): v is ViewKey {
  return v !== null && (VALID_VIEWS as string[]).includes(v);
}

export default function Visualize() {
  const { t, i18n } = useTranslation('visualize');
  useDocumentTitle(t('nav:visualize'));
  const [searchParams, setSearchParams] = useSearchParams();
  const viewParam = searchParams.get('view');
  const activeView: ViewKey = isValidView(viewParam) ? viewParam : 'strata';

  const { data, isLoading, isError, error, refetch, isFetching } =
    useVisualizationData();

  // M3a: cross-view trace selection（URL `?sel=artwork:UUID`，4 视图共享）
  const { selection, setSelection } = useVisualizationSelection();
  const selectedArtworkId =
    selection?.kind === 'artwork' ? selection.id : null;
  const onArtworkSelect = useCallback(
    (artworkId: string | null) => {
      setSelection(artworkId ? { kind: 'artwork', id: artworkId } : null);
    },
    [setSelection]
  );

  // 选中作品的 title（用于 selection chip）
  const selectedArtworkTitle = useMemo(() => {
    if (!selectedArtworkId || !data) return null;
    const aw = data.artworks.find((a) => a.id === selectedArtworkId);
    if (!aw) return selectedArtworkId.slice(0, 8); // 兜底显示 id 前缀
    return (
      aw.title_en ||
      aw.title_cn ||
      aw.id.slice(0, 8)
    );
  }, [selectedArtworkId, data]);

  const setView = (v: ViewKey) => {
    const next = new URLSearchParams(searchParams);
    next.set('view', v);
    // 切 view 时重置 time scrubber（Strata 用 year，Markets 用 date，
    // 复用同一个 `t` 参数语义不同；重置 = max 是最简单且无歧义的选择）
    next.delete('t');
    setSearchParams(next, { state: BELOW_APP_BAR });
  };

  const tabs = useMemo(
    () =>
      VALID_VIEWS.map((v) => ({
        key: v,
        label: t(`view.${v}`),
      })),
    [t]
  );

  return (
    <div className="px-4 lg:px-8 py-3 lg:py-6 space-y-3 lg:space-y-6">
      {/* 移动端：导航栏已经写着当前页，标题和副标题只留给屏幕阅读器，把高度让给图 */}
      <header className={selectedArtworkTitle ? 'space-y-2' : 'max-lg:sr-only lg:space-y-2'}>
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="sr-only lg:not-sr-only text-2xl font-bold tracking-tight">{t('title')}</h1>
          {/* M3a: selection chip —— 显示当前跨视图选中的作品，× 清除 */}
          {selectedArtworkId && selectedArtworkTitle && (
            <span
              data-testid="visualize-selection-chip"
              className="inline-flex items-center gap-2 px-2 py-1 border border-foreground text-xs font-mono"
            >
              <span className="text-muted-foreground uppercase tracking-wider">
                {t('selection.label')}
              </span>
              <span className="max-w-[12rem] truncate">
                {selectedArtworkTitle}
              </span>
              <button
                type="button"
                onClick={() => setSelection(null)}
                aria-label={t('selection.clear')}
                className="-my-3 -mr-2 p-4 lg:m-0 lg:p-0 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
        </div>
        <p className="hidden lg:block text-sm text-muted-foreground">{t('subtitle')}</p>
      </header>

      {/* Tab bar —— 移动端吸顶：终端视图有几千像素长，切视图不该先滚回顶部。
          -mx-4 让底色铺满整宽，内容从下面滚过时不露边。全屏时停在系统时间块的下沿，
          before: 把它上面那一截也盖住 */}
      <nav className="flex items-center justify-between border-b border-border gap-2 max-lg:sticky max-lg:top-[var(--spacing-sticky-top)] max-lg:z-20 max-lg:-mx-4 max-lg:clock-row max-lg:-mt-3 bg-background max-lg:before:absolute max-lg:before:inset-x-0 max-lg:before:bottom-full max-lg:before:h-[var(--spacing-sticky-top)] max-lg:before:bg-background">
        <div className="flex flex-1 lg:flex-none overflow-x-auto -mx-1 px-1 scrollbar-none">
          {tabs.map((tab) => {
            const selected = activeView === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setView(tab.key)}
                className={`flex-1 lg:flex-none min-h-11 lg:min-h-0 px-2 lg:px-4 lg:py-2.5 text-xs lg:text-sm uppercase tracking-normal lg:tracking-wider whitespace-nowrap transition-colors border-b-2 -mb-px ${
                  selected
                    ? 'border-foreground text-foreground font-medium'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
                aria-selected={selected}
                role="tab"
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <IconButton
          variant="ghost"
          label={t('refresh')}
          onClick={() => refetch()}
          disabled={isFetching}
          className="max-lg:mr-[min(0px,calc(var(--clock-row-right)-0.75rem))] shrink-0 md:size-11 lg:size-10"
        >
          <RefreshCw className={isFetching ? 'animate-spin' : ''} />
        </IconButton>
      </nav>

      {/* 手上有数据但这次没刷新成功：图照常看，只用一行说明数据是什么时候的 */}
      {isError && data && (
        <p role="status" className="max-lg:pl-[max(0px,calc(var(--clock-left)-1rem))] max-lg:pr-[max(0px,calc(var(--clock-right)-1rem))] text-xs font-mono text-muted-foreground">
          {t('stale', {
            time: new Date(data.fetchedAt).toLocaleString(i18n.language, {
              dateStyle: 'medium',
              timeStyle: 'short',
            }),
          })}
        </p>
      )}

      {isLoading && (
        <div className="flex items-center justify-center py-24 text-muted-foreground gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm">{t('loading')}</span>
        </div>
      )}

      {isError && !data && (
        <div className="py-12 text-center space-y-3">
          <p className="text-sm text-destructive">
            {t('error')}: {(error as Error)?.message ?? 'unknown'}
          </p>
          <Button variant="outline" size="small" onClick={() => refetch()}>
            {t('errorRetry')}
          </Button>
        </div>
      )}

      {data && (
        <section role="tabpanel" aria-label={t(`view.${activeView}`)}>
          {activeView === 'strata' && (
            <StrataView
              artworks={data.artworks}
              editions={data.editions}
              history={data.history}
              selectedArtworkId={selectedArtworkId}
              onArtworkSelect={onArtworkSelect}
            />
          )}
          <Suspense
            fallback={
              <div className="py-12 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            }
          >
            {activeView === 'markets' && (
              <MarketsView
                artworks={data.artworks}
                editions={data.editions}
                selectedArtworkId={selectedArtworkId}
                onArtworkSelect={onArtworkSelect}
              />
            )}
            {activeView === 'terminal' && (
              <TerminalView
                artworks={data.artworks}
                editions={data.editions}
                locations={data.locations}
                fetchedAt={data.fetchedAt}
                selectedArtworkId={selectedArtworkId}
                onArtworkSelect={onArtworkSelect}
              />
            )}
            {activeView === 'diaspora' && (
              <DiasporaView
                artworks={data.artworks}
                editions={data.editions}
                locations={data.locations}
                history={data.history}
                selectedArtworkId={selectedArtworkId}
                onArtworkSelect={onArtworkSelect}
              />
            )}
          </Suspense>
        </section>
      )}
    </div>
  );
}
