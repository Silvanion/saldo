/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import { AppProvider, useApp } from './app/providers/AppContext';
import { AppViewRouter } from './app/AppViewRouter';

import * as localDb from './services/localDb';

vi.mock('./services/localDb', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    loadState: vi.fn().mockResolvedValue(null),
    saveState: vi.fn().mockResolvedValue(undefined),
  };
});

const TestHarness = () => {
  const app = useApp();
  React.useEffect(() => {
    app.setActiveView('settings');
  }, [app]);
  
  return (
    <AppViewRouter 
      onOpenTxModal={vi.fn()}
      onOpenBudgetModal={vi.fn()}
      onOpenPaymentModal={vi.fn()}
      onTriggerCalendarReminder={vi.fn()}
      onOpenGoalModal={vi.fn()}
      onOpenGoalDepositModal={vi.fn()}
      onOpenProfileModal={vi.fn()}
      onOpenPinModal={vi.fn()}
      openModal={vi.fn()}
    />
  );
};

describe('Full App Diagnostic Loop - Forms', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: vi.fn(() => null),
        setItem: vi.fn(),
        removeItem: vi.fn()
      },
      writable: true
    });
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    
    // Mock localDb.loadState to return a default profile so settings forms render
    vi.mocked(localDb.loadState).mockResolvedValue({
      profiles: [{ id: 'p1', name: 'Test Profile', kind: 'personal', avatar: '👤', accounts: [], currency: 'PLN' } as unknown as any],
      activeProfileId: 'p1',
      recurringRules: [],
      transactionRules: [],
      schemaVersion: 2,
      updatedAt: '2026-08-04T10:00:00.000Z',
      lastModifiedBy: 'test'
    });
  });

  it('should test all forms', async () => {
    let renderResult: ReturnType<typeof render> | undefined;
    await act(async () => {
      renderResult = render(
        <AppProvider>
          <TestHarness />
        </AppProvider>
      );
    });

    const openTab = async (name: RegExp) => {
      const button = await screen.findByRole('button', { name }, { timeout: 5000 });
      await act(async () => {
        fireEvent.click(button);
      });
    };
    const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

    await openTab(/^Konta/);
    await act(async () => {
      fill('Nazwa konta', 'Nowe Konto');
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Zapisz konto' }));
    });
    expect(screen.getByLabelText('Edytuj konto Nowe Konto')).toBeTruthy();

    await openTab(/^Automatyzacja/);
    await act(async () => {
      fill('Słowo w opisie', 'Biedronka');
      fireEvent.click(screen.getByRole('button', { name: 'Dodaj regułę' }));
    });
    await act(async () => {
      fill('Nazwa', 'Czynsz');
      fill('Kwota (PLN)', '1500');
      fill('Pierwszy termin', '2026-08-01');
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Zapisz wpis cykliczny' }));
    });
    expect(screen.getByLabelText('Edytuj regułę cykliczną Czynsz')).toBeTruthy();

    // Expect no errors to have been logged
    expect(console.error).not.toHaveBeenCalled();
  });

  it('renders Profile Selector screen when activeProfileId is null and profiles exist', async () => {
    vi.mocked(localDb.loadState).mockResolvedValue({
      profiles: [
        { id: 'p1', name: 'Profil Osobisty', kind: 'personal', avatar: '👤', accounts: [], currency: 'PLN' } as any,
        { id: 'p2', name: 'Profil Wspólny', kind: 'shared', partnerName: 'Anna', avatar: '🏠', accounts: [], currency: 'PLN' } as any
      ],
      activeProfileId: null,
      recurringRules: [],
      transactionRules: [],
      schemaVersion: 2,
      updatedAt: '2026-08-04T10:00:00.000Z',
      lastModifiedBy: 'test'
    });

    const ProfileSelectorHarness = () => {
      const app = useApp();
      React.useEffect(() => {
        app.setActiveView('dashboard');
      }, [app]);
      
      return (
        <AppViewRouter 
          onOpenTxModal={vi.fn()}
          onOpenBudgetModal={vi.fn()}
          onOpenPaymentModal={vi.fn()}
          onTriggerCalendarReminder={vi.fn()}
          onOpenGoalModal={vi.fn()}
          onOpenGoalDepositModal={vi.fn()}
          onOpenProfileModal={vi.fn()}
          onOpenPinModal={vi.fn()}
          openModal={vi.fn()}
        />
      );
    };

    await act(async () => {
      render(
        <AppProvider>
          <ProfileSelectorHarness />
        </AppProvider>
      );
    });

    await screen.findByText('Wybierz profil do pracy');
    expect(screen.getByText('Profil Osobisty')).toBeDefined();
    expect(screen.getByText('Profil Wspólny')).toBeDefined();
  });
});
