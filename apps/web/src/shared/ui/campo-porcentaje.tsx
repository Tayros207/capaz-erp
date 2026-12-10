import { formatearCantidad } from '../formato/milesimas.ts';
import { CampoDeMilesimas, type PropsDeMilesimas } from './campo-milesimas.tsx';

/** Porcentaje con hasta tres decimales y el símbolo «%» dentro del campo. El valor entra y sale en milésimas de punto: 1.5 % = 1500, 18 % = 18000. */
export function CampoPorcentaje(props: PropsDeMilesimas) {
  return (
    <CampoDeMilesimas
      {...props}
      sufijo="%"
      textoDe={(m) => formatearCantidad(m).replace(/,/g, '')}
      mensajeInvalido="Escribe un porcentaje válido, por ejemplo 18 o 10.5."
    />
  );
}
