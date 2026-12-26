/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { SettingsView as ControlledSettingsView, type SettingsViewProps } from './SettingsView';
import type { SettingsTab } from './settings/settingsTabs';
import React, { useState } from 'react';

function SettingsView({ initialTab = null, ...props }: Omit<SettingsViewProps, 'tab' | 'onTabChange'> & { initialTab?: SettingsTab | null }) {
  const [tab, setTab] = useState<SettingsTab | null>(initialTab);
  return <ControlledSettingsView {...props} tab={tab} onTabChange={setTab} />;
}

const mockState = {
  profiles: [],
  activeProfileId: 'p1'
};

const mockProfiles = [
  { id: 'p1', name: 'Test Profile', kind: 'personal', avatar: '👤', currency: 'PLN', accounts: [] }
];

describe('SettingsView Diagnostic Loop', () => {
  afterEach(() => {
    cleanup();
  });

  it('should not throw on saving forms', () => {
    const saveState = vi.fn();
    const onUpdateProfile = vi.fn();
    const onSaveRecurringRules = vi.fn();
    const onSaveTransactionRules = vi.fn();
    const onSaveAccounts = vi.fn();

    const { container } = render(
      <SettingsView
        initialTab="profiles"
        showToast={vi.fn()}
        state={mockState as any}
        saveState={saveState}
        profiles={mockProfiles as any}
        activeProfileId="p1"
        onSelectProfile={vi.fn()}
        onUpdateProfile={onUpdateProfile}
        onDeleteProfile={vi.fn()}
        onOpenProfileModal={vi.fn()}
        onOpenPinModal={vi.fn()}
        onExportData={vi.fn()}
        onResetData={vi.fn()}
        onImportLocalData={vi.fn()}
        theme="light"
        onThemeChange={vi.fn()}
        recurringRules={[]}
        onSaveRecurringRules={onSaveRecurringRules}
        transactionRules={[]}
        onSaveTransactionRules={onSaveTransactionRules}
        onSaveAccounts={onSaveAccounts}
      />
    );

    // 1. Try editing the profile
    const editBtns = screen.getAllByTitle('Edytuj profil');
    if (editBtns.length > 0) {
      fireEvent.click(editBtns[0]);
      const saveProfileBtn = screen.getByText('Zapisz zmiany', { selector: 'button' });
      const nameInput = screen.getAllByDisplayValue('Test Profile')[0];
      fireEvent.change(nameInput, { target: { value: 'Test Profile changed' } });
      fireEvent.click(saveProfileBtn);
    }

    // 2. Konto: przy pustej liście formularz jest od razu otwarty
    fireEvent.click(screen.getByRole('button', { name: /^Konta/ }));
    fireEvent.change(screen.getByLabelText('Nazwa konta'), { target: { value: 'Nowe konto test' } });
    fireEvent.click(screen.getByText('Zapisz konto'));
    expect(onSaveAccounts).toHaveBeenCalledWith([expect.objectContaining({ name: 'Nowe konto test' })]);

    // 3. Reguła kategorii i wpis cykliczny
    fireEvent.click(screen.getByRole('button', { name: /^Automatyzacja/ }));
    fireEvent.change(screen.getByLabelText('Słowo w opisie'), { target: { value: 'testrule' } });
    fireEvent.click(screen.getByText('Dodaj regułę'));
    expect(onSaveTransactionRules).toHaveBeenCalledWith([expect.objectContaining({ pattern: 'testrule' })]);

    fireEvent.change(screen.getByLabelText('Nazwa'), { target: { value: 'Nowa platnosc' } });
    fireEvent.change(screen.getByLabelText('Kwota (PLN)'), { target: { value: '123,50' } });
    fireEvent.change(container.querySelector('input[type="date"]')!, { target: { value: '2026-10-10' } });
    fireEvent.click(screen.getByText('Zapisz wpis cykliczny'));
    expect(onSaveRecurringRules).toHaveBeenCalledWith([expect.objectContaining({ name: 'Nowa platnosc', amount: 123.5 })]);
  });

  it('shows error toast when importing JSON without valid database structure', async () => {
    class MockFileReader {
      result = '';
      onload: ((e: any) => void) | null = null;
      readAsText(file: any) {
        const text = file._content !== undefined ? file._content : '';
        this.result = text;
        if (this.onload) {
          this.onload({ target: { result: text } });
        }
      }
    }
    vi.stubGlobal('FileReader', MockFileReader);

    const showToast = vi.fn();
    render(
      <SettingsView
        initialTab="backup"
        state={mockState as any}
        saveState={vi.fn()}
        profiles={mockProfiles as any}
        activeProfileId="p1"
        onSelectProfile={vi.fn()}
        onUpdateProfile={vi.fn()}
        onDeleteProfile={vi.fn()}
        onOpenProfileModal={vi.fn()}
        onOpenPinModal={vi.fn()}
        onExportData={vi.fn()}
        onResetData={vi.fn()}
        onImportLocalData={vi.fn()}
        theme="light"
        onThemeChange={vi.fn()}
        recurringRules={[]}
        onSaveRecurringRules={vi.fn()}
        transactionRules={[]}
        onSaveTransactionRules={vi.fn()}
        onSaveAccounts={vi.fn()}
        showToast={showToast}
      />
    );

    const dropZone = document.getElementById('btn-restore-backup');
    expect(dropZone).toBeTruthy();

    const jsonStr = JSON.stringify({ notProfiles: [] });
    const invalidFile = new File([jsonStr], 'backup.json', { type: 'application/json' });
    Object.defineProperty(invalidFile, 'name', { value: 'backup.json' });
    (invalidFile as any)._content = jsonStr;

    fireEvent.drop(dropZone!, {
      dataTransfer: { files: [invalidFile] }
    });

    expect(showToast).toHaveBeenCalledWith(
      'Plik JSON nie zawiera prawidłowej bazy danych aplikacji Saldo.',
      'error'
    );
    expect(showToast).toHaveBeenCalledTimes(1);
  });

  it('shows error toast when importing corrupted JSON file', async () => {
    class MockFileReader {
      result = '';
      onload: ((e: any) => void) | null = null;
      readAsText(file: any) {
        const text = file._content !== undefined ? file._content : '';
        this.result = text;
        if (this.onload) {
          this.onload({ target: { result: text } });
        }
      }
    }
    vi.stubGlobal('FileReader', MockFileReader);

    const showToast = vi.fn();
    render(
      <SettingsView
        initialTab="backup"
        state={mockState as any}
        saveState={vi.fn()}
        profiles={mockProfiles as any}
        activeProfileId="p1"
        onSelectProfile={vi.fn()}
        onUpdateProfile={vi.fn()}
        onDeleteProfile={vi.fn()}
        onOpenProfileModal={vi.fn()}
        onOpenPinModal={vi.fn()}
        onExportData={vi.fn()}
        onResetData={vi.fn()}
        onImportLocalData={vi.fn()}
        theme="light"
        onThemeChange={vi.fn()}
        recurringRules={[]}
        onSaveRecurringRules={vi.fn()}
        transactionRules={[]}
        onSaveTransactionRules={vi.fn()}
        onSaveAccounts={vi.fn()}
        showToast={showToast}
      />
    );

    const dropZone = document.getElementById('btn-restore-backup');
    expect(dropZone).toBeTruthy();

    const corruptedStr = '{ not valid json :';
    const corruptedFile = new File([corruptedStr], 'corrupted.json', { type: 'application/json' });
    Object.defineProperty(corruptedFile, 'name', { value: 'corrupted.json' });
    (corruptedFile as any)._content = corruptedStr;

    fireEvent.drop(dropZone!, {
      dataTransfer: { files: [corruptedFile] }
    });

    expect(showToast).toHaveBeenCalledWith(
      'Błąd dekodowania pliku JSON. Upewnij się, że plik nie jest uszkodzony.',
      'error'
    );
    expect(showToast).toHaveBeenCalledTimes(1);
  });

  it('opens ConfirmModal when clicking export plain JSON data, cancels on Anuluj without calling onExportData or window.confirm', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    const onExportData = vi.fn();

    render(
      <SettingsView
        initialTab="backup"
        state={mockState as any}
        saveState={vi.fn()}
        profiles={mockProfiles as any}
        activeProfileId="p1"
        onSelectProfile={vi.fn()}
        onUpdateProfile={vi.fn()}
        onDeleteProfile={vi.fn()}
        onOpenProfileModal={vi.fn()}
        onOpenPinModal={vi.fn()}
        onExportData={onExportData}
        onResetData={vi.fn()}
        onImportLocalData={vi.fn()}
        theme="light"
        onThemeChange={vi.fn()}
        recurringRules={[]}
        onSaveRecurringRules={vi.fn()}
        transactionRules={[]}
        onSaveTransactionRules={vi.fn()}
        onSaveAccounts={vi.fn()}
        showToast={vi.fn()}
      />
    );

    const exportBtn = screen.getByText('Eksport czytelnych danych');
    fireEvent.click(exportBtn);

    // ConfirmModal should be open
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Potwierdź eksport danych')).toBeTruthy();
    expect(
      screen.getByText('Ten plik będzie zawierał czytelne dane finansowe. Zapisz go w bezpiecznym miejscu.')
    ).toBeTruthy();

    // Cancel modal
    const cancelBtn = screen.getByRole('button', { name: 'Anuluj' });
    fireEvent.click(cancelBtn);

    expect(onExportData).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('calls onExportData when confirmed in ConfirmModal without using window.confirm', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    const onExportData = vi.fn();

    // Mock URL.createObjectURL and revokeObjectURL for downloadFile in jsdom
    if (typeof URL.createObjectURL === 'undefined') {
      URL.createObjectURL = vi.fn(() => 'blob:mock-url');
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
      vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    }

    render(
      <SettingsView
        initialTab="backup"
        state={mockState as any}
        saveState={vi.fn()}
        profiles={mockProfiles as any}
        activeProfileId="p1"
        onSelectProfile={vi.fn()}
        onUpdateProfile={vi.fn()}
        onDeleteProfile={vi.fn()}
        onOpenProfileModal={vi.fn()}
        onOpenPinModal={vi.fn()}
        onExportData={onExportData}
        onResetData={vi.fn()}
        onImportLocalData={vi.fn()}
        theme="light"
        onThemeChange={vi.fn()}
        recurringRules={[]}
        onSaveRecurringRules={vi.fn()}
        transactionRules={[]}
        onSaveTransactionRules={vi.fn()}
        onSaveAccounts={vi.fn()}
        showToast={vi.fn()}
      />
    );

    const exportBtn = screen.getByText('Eksport czytelnych danych');
    fireEvent.click(exportBtn);

    expect(screen.getByRole('dialog')).toBeTruthy();

    const confirmBtn = screen.getByRole('button', { name: 'Eksportuj' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(onExportData).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('opens on profiles by default and has no cloud or Google integration', () => {
    render(
      <SettingsView
        state={mockState as any}
        saveState={vi.fn()}
        profiles={mockProfiles as any}
        activeProfileId="p1"
        onSelectProfile={vi.fn()}
        onUpdateProfile={vi.fn()}
        onDeleteProfile={vi.fn()}
        onOpenProfileModal={vi.fn()}
        onOpenPinModal={vi.fn()}
        onExportData={vi.fn()}
        onResetData={vi.fn()}
        onImportLocalData={vi.fn()}
        theme="light"
        onThemeChange={vi.fn()}
        recurringRules={[]}
        onSaveRecurringRules={vi.fn()}
        transactionRules={[]}
        onSaveTransactionRules={vi.fn()}
        onSaveAccounts={vi.fn()}
        showToast={vi.fn()}
      />
    );

    expect(document.getElementById('btn-settings-tab-cloud')).toBeNull();
    expect(screen.queryByText(/Google/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Konta/ }));
    expect(screen.getByLabelText('Nazwa konta')).toBeTruthy();

    // Telefon: powrót do spisu ustawień
    fireEvent.click(document.getElementById('btn-settings-back')!);
    expect(document.querySelector('#settings-panel')!.className).toContain('hidden');
  });

  it('encrypted backup asks for a separate export password and rejects a short one (SEC-02 C)', async () => {
    const createObjectURL = vi.fn(() => 'blob:mock-url');
    URL.createObjectURL = createObjectURL as any;
    const stateWithUnprotectedProfile = {
      profiles: [{ id: 'p1', name: 'Domowy bez PIN', kind: 'personal', currency: 'PLN', transactions: [] }],
      activeProfileId: 'p1'
    };

    render(
      <SettingsView
        initialTab="backup"
        state={stateWithUnprotectedProfile as any}
        saveState={vi.fn()}
        profiles={stateWithUnprotectedProfile.profiles as any}
        activeProfileId="p1"
        onSelectProfile={vi.fn()}
        onUpdateProfile={vi.fn()}
        onDeleteProfile={vi.fn()}
        onOpenProfileModal={vi.fn()}
        onOpenPinModal={vi.fn()}
        onExportData={vi.fn()}
        onResetData={vi.fn()}
        onImportLocalData={vi.fn()}
        theme="light"
        onThemeChange={vi.fn()}
        recurringRules={[]}
        onSaveRecurringRules={vi.fn()}
        transactionRules={[]}
        onSaveTransactionRules={vi.fn()}
        onSaveAccounts={vi.fn()}
        showToast={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText('Eksport zaszyfrowanej kopii'));

    expect(screen.getByText('Hasło do zaszyfrowanej kopii')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'krotkie' } });
    fireEvent.change(screen.getByLabelText('Powtórz hasło'), { target: { value: 'krotkie' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zaszyfruj i zapisz' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('co najmniej 12');

    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(createObjectURL).not.toHaveBeenCalled();
  });
});
