import { Component, type ReactNode } from "react";
import { View } from "react-native";
import { ErrorState } from "./Blocks";
import { space } from "./theme";

/** Si una pantalla falla al dibujarse, muestra un aviso en lugar de dejar todo en blanco. */
export class ScreenBoundary extends Component<{ children: ReactNode; name: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error(error); }
  componentDidUpdate(prev: { name: string }) { if (prev.name !== this.props.name && this.state.failed) this.setState({ failed: false }); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ padding: space.lg }}>
        <ErrorState where={`la pantalla ${this.props.name}`} message="Algo falló al mostrar esta pantalla. Tus datos guardados no se perdieron. Toca «Intentar de nuevo» o cambia de módulo." onRetry={() => this.setState({ failed: false })} />
      </View>
    );
  }
}
