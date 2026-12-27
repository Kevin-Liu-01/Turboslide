import { Dialog } from '../Dialog';
import type { AuthMethods, AuthState } from './auth-model';
import { AuthPlate, headingOf, useAuthState } from './AuthPlate';
import type { AuthActions } from './AuthPlate';

/**
 * The window host of the auth plate: the editor's sign in, over the deck, so an unsaved draft and
 * the live session stay. The chrome's one Dialog, its title the state's, closed by its close
 * button and Escape, with no action row and no Cancel. The plate is the body and the window is as
 * tall as it.
 */
export type AuthWindowProps = {
  methods: AuthMethods;
  actions: AuthActions;
  /** the state it opens in: the methods, or an error the address carried (`?error=`) */
  initial?: AuthState;
  onClose: () => void;
  onSignedIn?: () => void;
  /** the root of the controls' ids; `dialog.signIn` in the editor */
  control?: string;
  /** the gallery's clock and its sent state's last mail */
  now?: () => number;
  sentAt?: number;
};

export function AuthWindow({
  methods,
  actions,
  initial = { step: 'methods' },
  onClose,
  onSignedIn,
  control = 'dialog.signIn',
  now,
  sentAt,
}: AuthWindowProps) {
  const [state, dispatch] = useAuthState(initial);
  return (
    <Dialog
      title={headingOf(state, 'sign-in', 'window')}
      onClose={onClose}
      width={440}
      control={control}
      className="ts-auth ts-auth-window"
    >
      <AuthPlate
        host="window"
        methods={methods}
        actions={actions}
        state={state}
        dispatch={dispatch}
        control={control}
        {...(onSignedIn === undefined ? {} : { onSignedIn })}
        {...(now === undefined ? {} : { now })}
        {...(sentAt === undefined ? {} : { sentAt })}
      />
    </Dialog>
  );
}
