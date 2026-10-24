import { describe, expect, it } from 'vitest'
import { createSeed } from '../seed.ts'
import {
  addHoneyDoDetail,
  addHoneyDoItem,
  clearDoneHoneyDoItems,
  toggleHoneyDoItem,
  updateHoneyDoNotes,
} from './mutate.ts'

describe('Honey-Do mutations', () => {
  it('adds an open honey-do item and validates title length', () => {
    const data = createSeed()
    const failEmpty = addHoneyDoItem(data, { title: '   ' })
    expect(failEmpty.error).toBeDefined()
    expect(failEmpty.changes).toHaveLength(0)

    const result = addHoneyDoItem(data, { title: 'Fix leaking bathroom faucet' })
    expect(result.error).toBeUndefined()
    expect(result.data.honeyDoItems).toHaveLength(1)
    const item = result.data.honeyDoItems[0]
    expect(item.title).toBe('Fix leaking bathroom faucet')
    expect(item.done).toBe(false)
    expect(item.doneAt).toBeNull()
    expect(item.notes).toBe('')
    expect(result.changes).toEqual([
      {
        type: 'insert',
        table: 'honey_do_items',
        row: {
          id: item.id,
          household_id: data.household.id,
          title: 'Fix leaking bathroom faucet',
          done: false,
          done_at: null,
          created_by: null,
          notes: '',
        },
      },
    ])
  })

  it('toggles done and records done_at', () => {
    const data = createSeed()
    const added = addHoneyDoItem(data, { title: 'Fix sink' })
    const itemId = added.data.honeyDoItems[0].id

    const toggledDone = toggleHoneyDoItem(added.data, itemId)
    const doneItem = toggledDone.data.honeyDoItems.find((i) => i.id === itemId)
    expect(doneItem?.done).toBe(true)
    expect(doneItem?.doneAt).toBeTruthy()
    expect(toggledDone.changes).toHaveLength(1)
    expect(toggledDone.changes[0]).toMatchObject({
      type: 'update',
      table: 'honey_do_items',
      id: itemId,
      patch: { done: true, done_at: doneItem?.doneAt },
    })

    const toggledUndone = toggleHoneyDoItem(toggledDone.data, itemId)
    const undoneItem = toggledUndone.data.honeyDoItems.find((i) => i.id === itemId)
    expect(undoneItem?.done).toBe(false)
    expect(undoneItem?.doneAt).toBeNull()
    expect(toggledUndone.changes[0]).toMatchObject({
      type: 'update',
      table: 'honey_do_items',
      id: itemId,
      patch: { done: false, done_at: null },
    })
  })

  it('clears done items and their details', () => {
    let data = createSeed()
    data = addHoneyDoItem(data, { title: 'Item 1' }).data
    data = addHoneyDoItem(data, { title: 'Item 2' }).data
    const id1 = data.honeyDoItems[1].id
    const id2 = data.honeyDoItems[0].id

    data = addHoneyDoDetail(data, { itemId: id1, kind: 'note', body: 'Detail for 1' }).data
    data = addHoneyDoDetail(data, { itemId: id2, kind: 'note', body: 'Detail for 2' }).data

    // Mark Item 1 as done
    data = toggleHoneyDoItem(data, id1).data

    const cleared = clearDoneHoneyDoItems(data)
    expect(cleared.data.honeyDoItems.map((i) => i.id)).toEqual([id2])
    expect(cleared.data.honeyDoDetails.map((d) => d.itemId)).toEqual([id2])
    expect(cleared.changes).toEqual([
      {
        type: 'delete',
        table: 'honey_do_items',
        id: id1,
      },
    ])
  })

  it('updates notes on an item', () => {
    const data = createSeed()
    const added = addHoneyDoItem(data, { title: 'Mow lawn' })
    const itemId = added.data.honeyDoItems[0].id

    const updated = updateHoneyDoNotes(added.data, itemId, 'Use 4-inch deck height')
    expect(updated.data.honeyDoItems[0].notes).toBe('Use 4-inch deck height')
    expect(updated.changes).toEqual([
      {
        type: 'update',
        table: 'honey_do_items',
        id: itemId,
        patch: { notes: 'Use 4-inch deck height' },
      },
    ])
  })

  it('adds parts and links with validation', () => {
    let data = createSeed()
    data = addHoneyDoItem(data, { title: 'Fix sink' }).data
    const itemId = data.honeyDoItems[0].id

    // Part validation
    const failPart = addHoneyDoDetail(data, { itemId, kind: 'part', partName: '   ' })
    expect(failPart.error).toBeDefined()

    // Add valid part
    const withPart = addHoneyDoDetail(data, {
      itemId,
      kind: 'part',
      partName: 'Cartridge 1222',
      partNumber: '1222',
      whereToBuy: 'https://example.com',
      addedByType: 'assistant',
      addedByName: 'Barnaby',
    })
    expect(withPart.error).toBeUndefined()
    expect(withPart.data.honeyDoDetails).toHaveLength(1)
    const part = withPart.data.honeyDoDetails[0]
    expect(part.partName).toBe('Cartridge 1222')
    expect(part.partNumber).toBe('1222')
    expect(part.addedByType).toBe('assistant')
    expect(part.addedByName).toBe('Barnaby')

    // Link validation
    const failLink = addHoneyDoDetail(withPart.data, { itemId, kind: 'link', url: '   ' })
    expect(failLink.error).toBeDefined()

    // Add valid link
    const withLink = addHoneyDoDetail(withPart.data, {
      itemId,
      kind: 'link',
      linkTitle: 'Moen Tutorial',
      url: 'https://youtube.com/watch?v=123',
    })
    expect(withLink.data.honeyDoDetails).toHaveLength(2)
    const link = withLink.data.honeyDoDetails[1]
    expect(link.linkTitle).toBe('Moen Tutorial')
    expect(link.url).toBe('https://youtube.com/watch?v=123')
  })
})
