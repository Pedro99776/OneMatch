import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Sheet from './Sheet';

describe('Sheet', () => {
  it('fechada não renderiza nada', () => {
    render(<Sheet open={false} onClose={() => {}} title="Filtros">conteúdo</Sheet>);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('aberta é um diálogo com o título como nome', () => {
    render(<Sheet open onClose={() => {}} title="Filtros">conteúdo</Sheet>);
    expect(screen.getByRole('dialog', { name: 'Filtros' })).toBeInTheDocument();
    expect(screen.getByText('conteúdo')).toBeInTheDocument();
  });

  it('Esc fecha', () => {
    const onClose = vi.fn();
    render(<Sheet open onClose={onClose} title="Filtros">x</Sheet>);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('com duas abertas, Esc fecha só a de cima', () => {
    const below = vi.fn();
    const top = vi.fn();
    render(<>
      <Sheet open onClose={below} title="Embaixo">a</Sheet>
      <Sheet open onClose={top} title="Em cima">b</Sheet>
    </>);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(top).toHaveBeenCalledTimes(1);
    expect(below).not.toHaveBeenCalled();
  });
});
