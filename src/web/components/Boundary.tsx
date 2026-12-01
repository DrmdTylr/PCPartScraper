import { Component, type ReactNode } from 'react'
import { forgetKey } from '../data/keys.ts'
import { Notice } from './bits.tsx'

/** A mistake in one page must not leave a blank site. */
export class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <main>
        <Notice title="Something went wrong on this page" error>
          <div className="row">
            <button className="primary" type="button" onClick={() => location.reload()}>Reload</button>
            <button type="button" onClick={() => void forgetKey().then(() => location.reload())}>Use another code</button>
          </div>
        </Notice>
      </main>
    )
  }
}
