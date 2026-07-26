# Mover mídia no Preview

## Objetivo

Permitir reposicionar vídeos e imagens diretamente no Preview do Vídeo, usando a mesma área de edição visual já usada pelo Crop. A posição deve ser refletida no projetor.

## Escopo de interface

- O Preview recebe um botão `Mover`, habilitado apenas com uma mídia carregada.
- Enquanto o botão estiver pressionado, arrastar dentro da área útil do Preview move a mídia. Soltar o botão ou o ponteiro encerra o modo imediatamente.
- Não haverá campos de coordenadas, controles externos ou edição no painel principal.
- Uma opção no próprio Preview, `Restringir à área do projetor`, fica ligada inicialmente.
  - Ligada: o arrasto é limitado para que a mídia inteira permaneça dentro da área da resolução do projetor.
  - Desligada: o deslocamento é livre; a mídia pode ficar parcial ou totalmente fora da área projetada.
- O botão Mover e a restrição valem da mesma forma para vídeo e imagem. O Crop continua independente e permanece com seus próprios manipuladores.

## Modelo e fluxo

- O estado visual passa a transportar deslocamentos percentuais X e Y e a flag de restrição junto dos ajustes de brilho, contraste, crop, rotação e texto.
- O Preview converte o arrasto para percentuais da sua área útil, preservando a proporção usada para exibir a mídia.
- Com restrição ativa, o deslocamento é limitado pelos limites do retângulo renderizado da mídia. Sem restrição, não há clamp de posição.
- Ao enviar ao projetor, os valores seguem no mesmo pedido de reprodução. A janela do projetor aplica o deslocamento após o layout de crop/contain para que Preview e projeção coincidam.
- A posição é restabelecida quando o Preview mantém a mesma mídia. Carregar uma mídia diferente inicia a posição central, sem deslocamento.

## Tratamento de interação

- O modo Mover usa eventos de ponteiro e captura o ponteiro durante o arrasto, evitando que o arrasto termine ao sair da área do Preview.
- O modo é cancelado em `pointerup`, `pointercancel`, perda de foco, troca/remoção de mídia e fechamento do Preview.
- Enquanto Move estiver ativo, os manipuladores do Crop não iniciam um novo arrasto; o cursor e o estado visual tornam o modo explícito.
- O botão de redefinir ajustes também zera o deslocamento e devolve a mídia ao centro.

## Verificação

- Teste focado cobre os novos campos no contrato de Preview/projeção e a presença dos controles de Mover e restrição no Preview.
- Verificação manual: mover vídeo e imagem com a restrição ligada e desligada, incluindo um caso em que a mídia fica totalmente fora da projeção.
- Executar a suíte de testes relevante e `npm run build` para validar a integração Electron/Vite.
