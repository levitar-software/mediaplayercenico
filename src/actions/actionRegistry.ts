import type { ShortcutActionDefinition } from '../shortcuts/shortcutTypes'

export type ActionInputSupport = 'keyboard' | 'midi'

export interface AppActionDefinition extends ShortcutActionDefinition {
  supportedInputs: ActionInputSupport[]
}

function createTrackActions(trackId: 'A' | 'B'): AppActionDefinition[] {
  const prefix = `track${trackId}`
  const category = `Pista ${trackId}`

  return [
    {
      actionId: `${prefix}.playPause`,
      name: 'Play/Pause',
      category,
      description: `Toca ou pausa a Pista ${trackId}.`,
      controlType: 'toggle',
      supportedInputs: ['keyboard', 'midi'],
    },
    {
      actionId: `${prefix}.stop`,
      name: 'Stop',
      category,
      description: `Para a Pista ${trackId} e volta ao inicio.`,
      controlType: 'button',
      supportedInputs: ['keyboard', 'midi'],
    },
    {
      actionId: `${prefix}.restart`,
      name: 'Reiniciar',
      category,
      description: `Reinicia a faixa carregada na Pista ${trackId}.`,
      controlType: 'button',
      supportedInputs: ['keyboard', 'midi'],
    },
    {
      actionId: `${prefix}.volumeAbsolute`,
      name: 'Volume absoluto',
      category,
      description: `Define o volume da Pista ${trackId} diretamente pelo valor do fader.`,
      controlType: 'absolute',
      supportedInputs: ['midi'],
    },
    {
      actionId: `${prefix}.volumeUp`,
      name: 'Volume +',
      category,
      description: `Aumenta o volume da Pista ${trackId} em passos.`,
      controlType: 'increment',
      supportedInputs: ['keyboard', 'midi'],
    },
    {
      actionId: `${prefix}.volumeDown`,
      name: 'Volume -',
      category,
      description: `Diminui o volume da Pista ${trackId} em passos.`,
      controlType: 'decrement',
      supportedInputs: ['keyboard', 'midi'],
    },
    {
      actionId: `${prefix}.volumeMute`,
      name: 'Volume zero',
      category,
      description: `Alterna o volume da Pista ${trackId} entre zero e o ultimo valor audivel.`,
      controlType: 'toggle',
      supportedInputs: ['keyboard', 'midi'],
    },
    {
      actionId: `${prefix}.fadeToggle`,
      name: 'Fade In/Out',
      category,
      description: `Alterna o fade de volume da Pista ${trackId}.`,
      controlType: 'toggle',
      supportedInputs: ['midi'],
    },
  ]
}

function createEffectActions(): AppActionDefinition[] {
  const actions: AppActionDefinition[] = []

  for (let index = 1; index <= 10; index += 1) {
    actions.push({
      actionId: `effects.effect${index}.trigger`,
      name: `Disparar Efeito ${index}`,
      category: 'Efeitos Especiais',
      description: `Dispara o efeito ${index}.`,
      controlType: 'button',
      supportedInputs: index <= 4 ? ['keyboard', 'midi'] : ['midi'],
    })
    actions.push({
      actionId: `effects.effect${index}.stop`,
      name: `Parar Efeito ${index}`,
      category: 'Efeitos Especiais',
      description: `Interrompe o efeito ${index}.`,
      controlType: 'button',
      supportedInputs: ['midi'],
    })
  }

  actions.push(
    {
      actionId: 'effects.volumeAbsolute',
      name: 'Volume geral absoluto',
      category: 'Efeitos Especiais',
      description: 'Define diretamente o volume geral dos efeitos.',
      controlType: 'absolute',
      supportedInputs: ['midi'],
    },
    {
      actionId: 'effects.volumeUp',
      name: 'Volume geral +',
      category: 'Efeitos Especiais',
      description: 'Aumenta o volume geral dos efeitos em passos.',
      controlType: 'increment',
      supportedInputs: ['midi'],
    },
    {
      actionId: 'effects.volumeDown',
      name: 'Volume geral -',
      category: 'Efeitos Especiais',
      description: 'Diminui o volume geral dos efeitos em passos.',
      controlType: 'decrement',
      supportedInputs: ['midi'],
    },
    {
      actionId: 'effects.stopAll',
      name: 'Parar todos',
      category: 'Efeitos Especiais',
      description: 'Interrompe todos os efeitos em reproducao.',
      controlType: 'button',
      supportedInputs: ['keyboard', 'midi'],
    },
  )

  return actions
}

function createLumikitActions(): AppActionDefinition[] {
  const actions: AppActionDefinition[] = [
    {
      actionId: 'lumikit.blackout.toggle',
      name: 'Blackout',
      category: 'DMX / Lumikit',
      description: 'Alterna o blackout do Lumikit Show.',
      controlType: 'toggle',
      supportedInputs: ['midi'],
    },
  ]

  for (let index = 1; index <= 10; index += 1) {
    actions.push(
      {
        actionId: `lumikit.button.${index}.press`,
        name: `Acionar botao ${index}`,
        category: 'DMX / Lumikit',
        description: `Envia o comando de acionamento do botao DMX ${index}.`,
        controlType: 'button',
        supportedInputs: ['midi'],
      },
      {
        actionId: `lumikit.button.${index}.release`,
        name: `Liberar botao ${index}`,
        category: 'DMX / Lumikit',
        description: `Envia o comando de liberacao do botao DMX ${index}.`,
        controlType: 'button',
        supportedInputs: ['midi'],
      },
      {
        actionId: `lumikit.button.${index}.toggle`,
        name: `Toggle botao ${index}`,
        category: 'DMX / Lumikit',
        description: `Alterna o estado do botao DMX ${index}.`,
        controlType: 'toggle',
        supportedInputs: ['midi'],
      },
    )
  }

  return actions
}

export const actionRegistry: AppActionDefinition[] = [
  ...createTrackActions('A'),
  ...createTrackActions('B'),
  {
    actionId: 'crossfader.absolute',
    name: 'Valor absoluto',
    category: 'Crossfader',
    description: 'Define a posicao do crossfader diretamente.',
    controlType: 'absolute',
    supportedInputs: ['midi'],
  },
  {
    actionId: 'crossfader.stepTowardA',
    name: 'Mover para Pista A',
    category: 'Crossfader',
    description: 'Move o crossfader em passos para a Pista A.',
    controlType: 'decrement',
    supportedInputs: ['keyboard', 'midi'],
  },
  {
    actionId: 'crossfader.stepTowardB',
    name: 'Mover para Pista B',
    category: 'Crossfader',
    description: 'Move o crossfader em passos para a Pista B.',
    controlType: 'increment',
    supportedInputs: ['keyboard', 'midi'],
  },
  {
    actionId: 'crossfader.center',
    name: 'Centralizar',
    category: 'Crossfader',
    description: 'Centraliza o crossfader.',
    controlType: 'button',
    supportedInputs: ['keyboard', 'midi'],
  },
  {
    actionId: 'crossfader.fullA',
    name: 'Total para Pista A',
    category: 'Crossfader',
    description: 'Leva o crossfader totalmente para a Pista A.',
    controlType: 'button',
    supportedInputs: ['keyboard', 'midi'],
  },
  {
    actionId: 'crossfader.fullB',
    name: 'Total para Pista B',
    category: 'Crossfader',
    description: 'Leva o crossfader totalmente para a Pista B.',
    controlType: 'button',
    supportedInputs: ['keyboard', 'midi'],
  },
  ...createEffectActions(),
  ...createLumikitActions(),
  {
    actionId: 'master.volumeUp',
    name: 'Volume master +',
    category: 'Volume Geral',
    description: 'Aumenta o volume master do Windows em passos.',
    controlType: 'increment',
    supportedInputs: ['keyboard', 'midi'],
  },
  {
    actionId: 'master.volumeDown',
    name: 'Volume master -',
    category: 'Volume Geral',
    description: 'Diminui o volume master do Windows em passos.',
    controlType: 'decrement',
    supportedInputs: ['keyboard', 'midi'],
  },
  {
    actionId: 'master.toggleMute',
    name: 'Mute geral',
    category: 'Volume Geral',
    description: 'Alterna o volume master entre zero e o ultimo valor audivel.',
    controlType: 'toggle',
    supportedInputs: ['keyboard', 'midi'],
  },
  {
    actionId: 'panel.showTrackBAudio',
    name: 'Exibir Pista B Audios',
    category: 'Sistema',
    description: 'Abre a visualizacao de audios da Pista B.',
    controlType: 'button',
    supportedInputs: ['keyboard', 'midi'],
  },
  {
    actionId: 'panel.showEffects',
    name: 'Exibir Efeitos Sonoros',
    category: 'Sistema',
    description: 'Abre o painel de efeitos sonoros.',
    controlType: 'button',
    supportedInputs: ['keyboard', 'midi'],
  },
  {
    actionId: 'panel.showVideo',
    name: 'Exibir Video Player',
    category: 'Sistema',
    description: 'Abre o Video Player.',
    controlType: 'button',
    supportedInputs: ['keyboard', 'midi'],
  },
  {
    actionId: 'panel.showImage',
    name: 'Exibir Image Player',
    category: 'Sistema',
    description: 'Abre o Image Player.',
    controlType: 'button',
    supportedInputs: ['keyboard', 'midi'],
  },
  {
    actionId: 'system.openSettings',
    name: 'Abrir Configuracoes',
    category: 'Sistema',
    description: 'Abre a janela de configuracoes do aplicativo.',
    controlType: 'button',
    supportedInputs: ['keyboard', 'midi'],
  },
]

export function getActionDefinition(actionId: string) {
  return actionRegistry.find((action) => action.actionId === actionId) ?? null
}

export function getActionRegistryForInput(inputType: ActionInputSupport) {
  return actionRegistry.filter((action) => action.supportedInputs.includes(inputType))
}

export function groupActionsByCategory(inputType?: ActionInputSupport) {
  const groups = new Map<string, AppActionDefinition[]>()
  const actions = inputType ? getActionRegistryForInput(inputType) : actionRegistry

  for (const action of actions) {
    const current = groups.get(action.category) ?? []
    current.push(action)
    groups.set(action.category, current)
  }

  return [...groups.entries()].map(([category, actionsInCategory]) => ({
    category,
    actions: actionsInCategory,
  }))
}
