import { noChange } from 'lit';
import { type AttributePart, Directive, type DirectiveParameters, directive } from 'lit/directive.js';
import { ACTION_HANDLER_TAG } from './card-tags';
import { deepEqual } from './deep-equal';
import { type ActionHandlerOptions, fireEvent } from './utils';

interface ActionHandlerElement extends HTMLElement {
  actionHandler?: {
    options: ActionHandlerOptions;
    end?: (ev: Event) => void;
  };
}

class ActionHandler extends HTMLElement {
  private dblClickTimeout?: number;

  public bind(element: ActionHandlerElement, options: ActionHandlerOptions = {}) {
    if (element.actionHandler && deepEqual(options, element.actionHandler.options)) {
      return;
    }

    if (element.actionHandler?.end) {
      element.removeEventListener('click', element.actionHandler.end);
    }
    element.actionHandler = { options };

    if (options.disabled) {
      return;
    }

    element.actionHandler.end = (ev: Event): void => {
      // Prevent mouse event if touch event
      if (ev.cancelable) {
        ev.preventDefault();
      }
      if (options.hasDoubleClick) {
        if ((ev.type === 'click' && (ev as MouseEvent).detail < 2) || !this.dblClickTimeout) {
          this.dblClickTimeout = window.setTimeout(() => {
            this.dblClickTimeout = undefined;
            fireEvent(element, 'action', { action: 'tap' });
          }, 250);
        } else {
          clearTimeout(this.dblClickTimeout);
          this.dblClickTimeout = undefined;
          fireEvent(element, 'action', { action: 'double_tap' });
        }
      } else {
        fireEvent(element, 'action', { action: 'tap' });
      }
    };
    element.addEventListener('click', element.actionHandler.end);
  }
}

customElements.define(ACTION_HANDLER_TAG, ActionHandler);

const getActionHandler = (): ActionHandler =>
  document.body.querySelector<ActionHandler>(ACTION_HANDLER_TAG) ??
  document.body.appendChild(document.createElement(ACTION_HANDLER_TAG) as ActionHandler);

export const actionHandler = directive(
  class extends Directive {
    update(part: AttributePart, [options]: DirectiveParameters<this>) {
      getActionHandler().bind(part.element as ActionHandlerElement, options);
      return noChange;
    }
    render(_options?: ActionHandlerOptions) {}
  },
);
