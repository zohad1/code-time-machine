class Node:
    def __init__(self, value, next=None):
        self.value = value
        self.next = next


def reverse(node):
    behind = None
    while node:
        ahead = node.next
        node.next = behind
        behind = node
        node = ahead
    return behind


train = Node("engine", Node("coal", Node("mail", Node("caboose"))))
train = reverse(train)
print(train.value)
