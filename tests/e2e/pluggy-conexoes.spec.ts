import { expect, test } from '@playwright/test'
import { configuredConnections } from '../../backend/src/infra/config'

test('pluggy: lê a aplicação sem sufixo e a de outra pessoa com _2, ignorando conjunto incompleto', () => {
  const connections = configuredConnections({
    PLUGGY_CLIENT_ID: 'id-bruno',
    PLUGGY_CLIENT_SECRET: 'segredo-bruno',
    PLUGGY_ITEM_IDS: 'item-1, item-2',
    PLUGGY_CLIENT_ID_2: 'id-ana',
    PLUGGY_CLIENT_SECRET_2: 'segredo-ana',
    PLUGGY_ITEM_IDS_2: 'item-3',
    // sem itens: não entra
    PLUGGY_CLIENT_ID_3: 'id-sem-itens',
    PLUGGY_CLIENT_SECRET_3: 'segredo',
  })
  expect(connections).toEqual([
    { clientId: 'id-bruno', clientSecret: 'segredo-bruno', items: ['item-1', 'item-2'] },
    { clientId: 'id-ana', clientSecret: 'segredo-ana', items: ['item-3'] },
  ])
  expect(configuredConnections({})).toEqual([])
})
