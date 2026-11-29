import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { renderStoryMarkdown, storySectionIdFromFileName } from '../../../core/utils';
import { LoggerService } from '../../../core/services/logger/logger.service';
import { StoryPresentationService } from '../../../core/services/story-presentation/story-presentation.service';
import { StoryScriptService } from './services/story-script/story-script.service';

@Component({
  selector: 'app-dm-story',
  standalone: true,
  imports: [TranslocoPipe],
  templateUrl: './dm-story.component.html',
  styleUrl: './dm-story.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DmStoryComponent {
  readonly story = inject(StoryPresentationService);
  readonly scripts = inject(StoryScriptService);
  private readonly logger = inject(LoggerService);
  private readonly i18n = inject(TranslocoService);
  private loadedSectionVersion = '';

  readonly draggedSlideId = signal<string | null>(null);
  readonly insertBeforeSlideId = signal<string | null>(null);
  readonly uploadMessage = signal<string | null>(null);
  readonly uploading = signal(false);
  readonly scriptDraft = signal('');
  readonly scriptSaving = signal(false);
  readonly scriptEditing = signal(false);
  readonly scriptMessage = signal<string | null>(null);
  readonly scriptError = signal<string | null>(null);

  readonly activeSectionId = computed(() => this.story.activeSlide()?.sectionId ?? null);
  readonly savedScript = computed(() => {
    const sectionId = this.activeSectionId();
    return sectionId ? (this.scripts.section(sectionId)?.text ?? '') : '';
  });
  readonly scriptPreview = computed(() => renderStoryMarkdown(this.scriptDraft()));
  readonly scriptIsDirty = computed(() => this.scriptDraft() !== this.savedScript());
  readonly hasDuplicateSectionId = computed(() => {
    const sectionId = this.activeSectionId();
    if (!sectionId) return false;
    return this.story.slides().filter((slide) => slide.sectionId === sectionId).length > 1;
  });

  constructor() {
    effect(() => {
      const sectionId = this.activeSectionId();
      const section = sectionId ? this.scripts.section(sectionId) : null;
      const version = `${sectionId ?? ''}\u0000${section?.lastUpdated ?? 0}\u0000${section?.text ?? ''}`;
      if (version === this.loadedSectionVersion) return;

      this.loadedSectionVersion = version;
      this.scriptDraft.set(section?.text ?? '');
      this.scriptEditing.set(!(section?.text ?? '').trim());
      this.scriptMessage.set(null);
      this.scriptError.set(null);
    });
  }

  async onFilesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = this.sortFilesByLegacyOrder(Array.from(input.files ?? []));
    input.value = '';
    if (files.length === 0 || this.uploading()) return;

    this.uploading.set(true);
    this.uploadMessage.set(this.i18n.translate('story.feedback.uploading'));
    try {
      const { added, failed } = await this.story.addFiles(files, this.insertBeforeSlideId());
      if (added > 0) this.insertBeforeSlideId.set(null);
      const messages = [
        added > 0 ? this.i18n.translate('story.feedback.imagesAdded', { count: added }) : '',
        failed > 0 ? this.i18n.translate('story.error.upload', { count: failed }) : '',
      ].filter(Boolean);
      this.uploadMessage.set(
        messages.length > 0 ? messages.join(' ') : this.i18n.translate('story.feedback.noImages'),
      );
    } finally {
      this.uploading.set(false);
    }
  }

  /** Slides uploaded for the first time keep the order previously saved with their scripts. */
  private sortFilesByLegacyOrder(files: readonly File[]): File[] {
    return files
      .map((file, inputIndex) => {
        const sectionId = storySectionIdFromFileName(file.name);
        const persistedOrder = this.scripts.section(sectionId)?.order;
        return {
          file,
          inputIndex,
          persistedOrder: Number.isFinite(persistedOrder) ? Number(persistedOrder) : null,
        };
      })
      .sort((left, right) => {
        if (left.persistedOrder !== null && right.persistedOrder !== null) {
          return left.persistedOrder - right.persistedOrder || left.inputIndex - right.inputIndex;
        }
        if (left.persistedOrder !== null) return -1;
        if (right.persistedOrder !== null) return 1;
        return left.inputIndex - right.inputIndex;
      })
      .map(({ file }) => file);
  }

  setInsertBeforeSlide(event: Event): void {
    this.insertBeforeSlideId.set((event.target as HTMLSelectElement).value || null);
  }

  onDragStart(slideId: string, event: DragEvent): void {
    this.draggedSlideId.set(slideId);
    event.dataTransfer?.setData('text/plain', slideId);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }

  onDrop(targetSlideId: string, event: DragEvent): void {
    event.preventDefault();
    const sourceSlideId = this.draggedSlideId() || event.dataTransfer?.getData('text/plain');
    this.draggedSlideId.set(null);
    if (sourceSlideId) this.story.moveSlideBefore(sourceSlideId, targetSlideId);
  }

  stopDragging(): void {
    this.draggedSlideId.set(null);
  }

  moveSlide(slideId: string, offset: -1 | 1, event: Event): void {
    event.stopPropagation();
    this.story.moveSlide(slideId, offset);
  }

  removeSlide(slideId: string, event: Event): void {
    event.stopPropagation();
    this.story.removeSlide(slideId);
  }

  onScriptInput(event: Event): void {
    this.scriptDraft.set((event.target as HTMLTextAreaElement).value);
    this.scriptMessage.set(null);
    this.scriptError.set(null);
  }

  resetScriptDraft(): void {
    this.scriptDraft.set(this.savedScript());
    this.scriptEditing.set(false);
    this.scriptMessage.set(null);
    this.scriptError.set(null);
  }

  startScriptEditing(): void {
    this.scriptEditing.set(true);
    this.scriptMessage.set(null);
    this.scriptError.set(null);
  }

  async saveScript(): Promise<void> {
    const sectionId = this.activeSectionId();
    if (!sectionId || this.scriptSaving()) return;

    this.scriptSaving.set(true);
    this.scriptMessage.set(null);
    this.scriptError.set(null);
    try {
      await this.scripts.saveSection(sectionId, this.scriptDraft());
      this.scriptEditing.set(false);
      this.scriptMessage.set(this.i18n.translate('story.feedback.saved', { section: sectionId }));
    } catch (error) {
      this.logger.error('DmStoryComponent.saveScript', error);
      this.scriptError.set(this.i18n.translate('story.error.save'));
    } finally {
      this.scriptSaving.set(false);
    }
  }
}
